import { createClient } from '@supabase/supabase-js'
import { parseISO, format, addDays } from 'date-fns'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { getFeriados, getFeriadosProvinciales, esFeriado } from '@/lib/feriados'
import { ARGENTINA_TZ } from '@/lib/timezone'
import { getAuthenticatedClient } from '@/lib/google-calendar'

// Lanzada cuando no se pudo verificar el Google Calendar del profesional
// (token vencido, error de red, etc.) — el booking público no debe mostrar
// horarios como libres sin haber podido chequearlos contra el calendario
// real. Vive acá (no en route.ts) porque es la lógica de disponibilidad la
// que decide cuándo chequear Google.
export class GoogleAvailabilityError extends Error {}

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' }) } }
  )
}

// Único valor que hace que un turno/entrevista NO bloquee un slot. Fuente
// única de verdad para "turno/entrevista bloqueante" — usada en los 4
// lugares de este archivo que consultan ocupación (precargada o por día),
// para que el generador de slots OSDE y el link público de reservas nunca
// diverjan. `.not(col,'eq',valor)` en vez de `.not(col,'in','("valor")')`:
// un único valor a excluir no necesita el parseo de listas entre comillas
// de PostgREST — menos superficie para un bug de sintaxis.
export const ESTADO_TURNO_CANCELADO = 'cancelado'
const ESTADO_ENTREVISTA_CANCELADA = 'cancelada'

function pad(n: number) { return String(n).padStart(2, '0') }
function timeToMin(t: string) { const [h, m] = t.split(':').map(Number); return h * 60 + m }
function minToTime(m: number) { return `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }

export type FranjaHoraria = { inicio: number; fin: number }
type HorarioDiaViejo = { activo: boolean; inicio: number; fin: number }
export type HorarioDia = { activo: boolean; franjas?: FranjaHoraria[] } | HorarioDiaViejo

// Subconjunto de `profiles` que necesita el cálculo — exactamente los campos
// que lee la lógica de abajo, no todo lo que booking/disponibilidad
// selecciona (precio/moneda/visible/plan se resuelven antes, vía
// resolverTipoReserva, y no hacen falta acá).
export type PerfilParaSlots = {
  id: string
  agenda_hora_inicio: number | null
  agenda_hora_fin: number | null
  horarios_por_dia: unknown
  feriados_nacionales: boolean | null
  feriados_provinciales: boolean | null
  provincia: string | null
  booking_tiempo_entre: number | null
  booking_anticipacion_minutos: number | null
}

export type SlotLibre = { inicio: Date; fin: Date }

// Intervalos ocupados por eventos de Google ya obtenidos para un rango —
// separados en "con hora" (se convierten a minutos del día al aplicarlos) y
// "día completo" (bloquean el día entero, sin importar franja/horario).
export type EventosOcupadosGoogle = {
  eventosConHora: Array<{ inicio: Date; fin: Date }>
  diasCompletos: Set<string> // 'YYYY-MM-DD' en hora ART
}

// turnos/entrevistas ya obtenidos para un rango — se filtran por `fecha`
// adentro de calcularSlotsLibres, igual que haría una query por día.
export type OcupacionPrecargada = {
  turnos: Array<{ fecha_hora: string; duracion_min: number | null }>
  entrevistas: Array<{ fecha: string; hora: string; duracion: number | null }>
}

// Un solo events.list por rango, con paginación. Si el profesional no tiene
// Google conectado, devuelve el resultado "vacío" (sin eventos, sin días
// completos) — nunca lanza por esto, solo por una falla real de la API.
export async function obtenerEventosOcupados(
  profileId: string,
  desde: Date,
  hasta: Date,
): Promise<EventosOcupadosGoogle> {
  const db = serviceClient()

  const { data: googleTokens, error: errorTokens } = await db
    .from('google_calendar_tokens')
    .select('*')
    .eq('terapeuta_id', profileId)
    .eq('sync_enabled', true)
    .maybeSingle()

  if (errorTokens) throw new Error('No se pudo leer la conexión de Google Calendar')
  if (!googleTokens) return { eventosConHora: [], diasCompletos: new Set() }

  const calendarClient = await getAuthenticatedClient(googleTokens, profileId)
  const calendarId = googleTokens.calendar_id || 'primary'

  const eventosConHora: Array<{ inicio: Date; fin: Date }> = []
  const diasCompletos = new Set<string>()

  let pageToken: string | undefined
  do {
    const response = await calendarClient.events.list({
      calendarId,
      timeMin: desde.toISOString(),
      timeMax: hasta.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      pageToken,
    })

    for (const e of response.data.items ?? []) {
      if (!e.id) continue
      if (e.start?.dateTime && e.end?.dateTime) {
        eventosConHora.push({ inicio: new Date(e.start.dateTime), fin: new Date(e.end.dateTime) })
      } else if (e.start?.date && e.end?.date) {
        // end.date es exclusivo (convención de Google para eventos de todo
        // el día) — un evento de varios días bloquea cada día del rango.
        let d = e.start.date
        while (d < e.end.date) {
          diasCompletos.add(d)
          d = format(addDays(parseISO(d), 1), 'yyyy-MM-dd')
        }
      }
    }

    pageToken = response.data.nextPageToken ?? undefined
  } while (pageToken)

  return { eventosConHora, diasCompletos }
}

// turnos + entrevistas ya obtenidos para un rango (un solo query por tabla,
// no uno por día) — para que el generador de slots OSDE no repita la query
// por cada combinación de sede/día del horizonte.
export async function precargarOcupacion(
  profesionalId: string,
  desde: Date,
  hasta: Date,
): Promise<OcupacionPrecargada> {
  const db = serviceClient()
  const desdeFecha = format(toZonedTime(desde, ARGENTINA_TZ), 'yyyy-MM-dd')
  const hastaFecha = format(toZonedTime(hasta, ARGENTINA_TZ), 'yyyy-MM-dd')

  const [{ data: turnos, error: errorTurnos }, { data: entrevistas, error: errorEntrevistas }] = await Promise.all([
    db.from('turnos')
      .select('fecha_hora, duracion_min')
      .eq('terapeuta_id', profesionalId)
      .gte('fecha_hora', desde.toISOString())
      .lte('fecha_hora', hasta.toISOString())
      .not('estado', 'eq', ESTADO_TURNO_CANCELADO),
    db.from('entrevistas')
      .select('fecha, hora, duracion')
      .eq('terapeuta_id', profesionalId)
      .gte('fecha', desdeFecha)
      .lte('fecha', hastaFecha)
      .not('estado', 'eq', ESTADO_ENTREVISTA_CANCELADA),
  ])

  if (errorTurnos || errorEntrevistas) {
    throw new Error('No se pudo leer la ocupación (turnos/entrevistas) del profesional')
  }

  return { turnos: turnos ?? [], entrevistas: entrevistas ?? [] }
}

// Cálculo de disponibilidad para UN día y UNA sede (o legacy sin sede) —
// misma lógica que tenía booking/disponibilidad/route.ts, ahora reusable.
//
// `eventosOcupadosGoogle`/`ocupacionPrecargada` son OPCIONALES: si no vienen,
// esta función hace exactamente lo que hacía la ruta antes (busca Google y
// turnos/entrevistas ella misma, en el mismo punto del flujo — recién
// después de confirmar que queda al menos un slot futuro posible, para no
// pegarle a Google en días que de todos modos iban a quedar vacíos). Si
// vienen (el generador de slots OSDE los precarga una vez para todo un
// horizonte), se usan directo y se filtran acá por `fecha`.
export async function calcularSlotsLibres(params: {
  profile: PerfilParaSlots
  sede: { id: string } | null
  fecha: string // YYYY-MM-DD
  duracionMin: number
  eventosOcupadosGoogle?: EventosOcupadosGoogle
  ocupacionPrecargada?: OcupacionPrecargada
}): Promise<SlotLibre[]> {
  const { profile, sede, fecha, duracionMin } = params
  const db = serviceClient()

  // ---------- franjas: por sede o legacy (sin cambios de comportamiento) ----------
  let franjas: FranjaHoraria[]

  if (sede) {
    // dia_semana en horarios_sucursal: 0=Lunes...6=Domingo.
    const diaSemanaSede = (new Date(fecha + 'T12:00:00').getDay() + 6) % 7
    const { data: bloques, error: errorBloques } = await db
      .from('horarios_sucursal')
      .select('hora_inicio, hora_fin')
      .eq('sucursal_id', sede.id)
      .eq('dia_semana', diaSemanaSede)

    if (errorBloques) throw new Error('No se pudo leer los horarios de la sede')
    if (!bloques || bloques.length === 0) return []

    franjas = bloques.map((b) => {
      const [hi, mi] = b.hora_inicio.split(':').map(Number)
      const [hf, mf] = b.hora_fin.split(':').map(Number)
      return { inicio: hi + mi / 60, fin: hf + mf / 60 }
    })
  } else {
    const DIAS_KEY = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
    const diaNombre = DIAS_KEY[new Date(fecha + 'T12:00:00').getDay()]
    const horariosDia = (profile.horarios_por_dia as Record<string, HorarioDia> | null)?.[diaNombre]
    if (horariosDia && !horariosDia.activo) return []

    const horarioDiaRaw = horariosDia as Record<string, unknown> | undefined
    if (horarioDiaRaw && Array.isArray(horarioDiaRaw.franjas)) {
      franjas = horarioDiaRaw.franjas as FranjaHoraria[]
    } else if (horarioDiaRaw) {
      franjas = [{ inicio: (horarioDiaRaw.inicio as number) ?? profile.agenda_hora_inicio ?? 9, fin: (horarioDiaRaw.fin as number) ?? profile.agenda_hora_fin ?? 20 }]
    } else {
      franjas = [{ inicio: profile.agenda_hora_inicio ?? 9, fin: profile.agenda_hora_fin ?? 20 }]
    }
  }

  // ---------- feriados ----------
  if (profile.feriados_nacionales || profile.feriados_provinciales) {
    const anio = new Date(fecha).getFullYear()
    const [nacionales, provinciales] = await Promise.all([
      profile.feriados_nacionales ? getFeriados(anio) : Promise.resolve([]),
      profile.feriados_provinciales && profile.provincia
        ? getFeriadosProvinciales(anio, profile.provincia)
        : Promise.resolve([]),
    ])
    const todosFeriados = [...nacionales, ...provinciales]
    const fechaObj = new Date(fecha + 'T12:00:00')
    if (esFeriado(fechaObj, todosFeriados)) return []
  }

  // ---------- generar slots posibles y filtrar pasados/anticipación ----------
  const buffer = profile.booking_tiempo_entre ?? 10
  const anticipacion = profile.booking_anticipacion_minutos ?? 60

  const allSlotsMin: number[] = []
  for (const franja of franjas) {
    let cur = franja.inicio * 60
    const endMin = franja.fin * 60
    while (cur + duracionMin <= endMin) {
      allSlotsMin.push(cur)
      cur += duracionMin + buffer
    }
  }

  const nowMin = (() => {
    const now = toZonedTime(new Date(), ARGENTINA_TZ)
    const todayStr = format(now, 'yyyy-MM-dd')
    if (todayStr !== fecha) return -1
    return now.getHours() * 60 + now.getMinutes() + anticipacion
  })()

  const futureSlotsMin = nowMin >= 0 ? allSlotsMin.filter((m) => m > nowMin) : allSlotsMin
  if (futureSlotsMin.length === 0) return []

  // ---------- ocupación: turnos + entrevistas (precargados o por día) ----------
  const dayStart = fromZonedTime(`${fecha}T00:00:00`, ARGENTINA_TZ)
  const dayEnd = fromZonedTime(`${fecha}T23:59:59`, ARGENTINA_TZ)

  let turnosDelDia: Array<{ fecha_hora: string; duracion_min: number | null }>
  let entrevistasDelDia: Array<{ hora: string; duracion: number | null }>

  if (params.ocupacionPrecargada) {
    turnosDelDia = params.ocupacionPrecargada.turnos.filter(
      (t) => format(toZonedTime(parseISO(t.fecha_hora), ARGENTINA_TZ), 'yyyy-MM-dd') === fecha
    )
    entrevistasDelDia = params.ocupacionPrecargada.entrevistas.filter((e) => e.fecha === fecha)
  } else {
    const [{ data: turnos, error: errorTurnos }, { data: entrevistas, error: errorEntrevistas }] = await Promise.all([
      db.from('turnos')
        .select('fecha_hora, duracion_min')
        .eq('terapeuta_id', profile.id)
        .gte('fecha_hora', dayStart.toISOString())
        .lte('fecha_hora', dayEnd.toISOString())
        .not('estado', 'eq', ESTADO_TURNO_CANCELADO),
      db.from('entrevistas')
        .select('hora, duracion')
        .eq('terapeuta_id', profile.id)
        .eq('fecha', fecha)
        .not('estado', 'eq', ESTADO_ENTREVISTA_CANCELADA),
    ])
    if (errorTurnos || errorEntrevistas) {
      throw new Error('No se pudo leer la ocupación (turnos/entrevistas) del día')
    }
    turnosDelDia = turnos ?? []
    entrevistasDelDia = entrevistas ?? []
  }

  const occupiedMin: Array<[number, number]> = []
  for (const t of turnosDelDia) {
    const d = toZonedTime(parseISO(t.fecha_hora), ARGENTINA_TZ)
    const slotStart = d.getHours() * 60 + d.getMinutes()
    occupiedMin.push([slotStart, slotStart + (t.duracion_min ?? duracionMin)])
  }
  for (const e of entrevistasDelDia) {
    const slotStart = timeToMin(e.hora)
    occupiedMin.push([slotStart, slotStart + (e.duracion ?? 30)])
  }

  // ---------- eventos de Google: los ya provistos, o buscarlos ahora ----------
  // (acá, recién después de confirmar que hay slots futuros posibles — mismo
  // punto del flujo que tenía la ruta original, para no pegarle a Google en
  // días que de todos modos iban a quedar vacíos).
  let eventosGoogle: EventosOcupadosGoogle
  if (params.eventosOcupadosGoogle) {
    eventosGoogle = params.eventosOcupadosGoogle
  } else {
    try {
      eventosGoogle = await obtenerEventosOcupados(profile.id, dayStart, dayEnd)
    } catch (err) {
      console.error('[booking/slots] Error verificando Google Calendar:', err)
      throw new GoogleAvailabilityError('No pudimos verificar la disponibilidad en este momento. Intentá nuevamente en unos minutos.')
    }
  }

  if (eventosGoogle.diasCompletos.has(fecha)) return []

  for (const ev of eventosGoogle.eventosConHora) {
    if (ev.fin <= dayStart || ev.inicio >= dayEnd) continue
    const inicioLocal = toZonedTime(ev.inicio, ARGENTINA_TZ)
    const finLocal = toZonedTime(ev.fin, ARGENTINA_TZ)
    occupiedMin.push([
      inicioLocal.getHours() * 60 + inicioLocal.getMinutes(),
      finLocal.getHours() * 60 + finLocal.getMinutes(),
    ])
  }

  // ---------- filtro final de solapamiento ----------
  const availableMin = futureSlotsMin.filter((sStart) => {
    const sEnd = sStart + duracionMin
    return !occupiedMin.some(([oStart, oEnd]) => sStart < oEnd && sEnd > oStart)
  })

  return availableMin.map((m) => {
    const inicio = fromZonedTime(`${fecha}T${minToTime(m)}:00`, ARGENTINA_TZ)
    return { inicio, fin: new Date(inicio.getTime() + duracionMin * 60000) }
  })
}
