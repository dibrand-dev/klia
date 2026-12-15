import { NextResponse, type NextRequest } from 'next/server'
import crypto from 'node:crypto'
import { format } from 'date-fns'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'
import { requireOsdeAuth } from '@/lib/osde/guard'
import { osdeError, operationOutcome } from '@/lib/osde/errors'
import { getOsdeConfig } from '@/lib/osde/config'
import { serviceClient } from '@/lib/supabase/service'
import { ESTADO_TURNO_CANCELADO } from '@/lib/booking/slots'
import { apellidoNombre, buildTelecom, isoArtConMs, isoArtSinMs } from '@/lib/osde/fhir-helpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CUIT_RE = /^\d{11}$/
// Formato que dice mandar la spec: ISO 8601 con offset explícito, sin
// milisegundos (ej. "2026-12-01T00:00:00-03:00"). Se admite también "Z".
const FECHA_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/
const MODALIDADES_VALIDAS = new Set(['AMB', 'VR'])

function conNoStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function badRequest(text: string): NextResponse {
  return conNoStore(operationOutcome(400, 'structure', text))
}

// --------------------------------------------------------------------
// Parseo de cada entry del Bundle batch de entrada
// --------------------------------------------------------------------

type EntradaParseada = {
  urlOriginal: string
  cuit: string
  locationId: string
  dateGe: string
  dateLe: string
  appointmentTypes: string[]
  planPrefijo: string
  planNombre: string
  horaDesde: number
  horaHasta: number
  specialty: string
  sortDesc: boolean
  count: number | null
  plan: string | null
}

type ParseResultado = { ok: true; entrada: EntradaParseada } | { ok: false; mensaje: string }

function parseEntry(urlStr: string): ParseResultado {
  const qIndex = urlStr.indexOf('?')
  const query = qIndex >= 0 ? urlStr.slice(qIndex + 1) : ''
  const params = new URLSearchParams(query) // URLSearchParams ya decodifica %2C, etc.

  const cuit = params.get('practitioner.identifier')
  if (!cuit) return { ok: false, mensaje: 'Debe ingresar el parámetro practitioner.identifier' }
  if (!CUIT_RE.test(cuit)) return { ok: false, mensaje: 'El CUIT de practitioner.identifier no es válido' }

  const locationId = params.get('location.identifier')
  if (!locationId) return { ok: false, mensaje: 'Debe ingresar el parámetro location.identifier' }

  const dateValues = params.getAll('date')
  const geRaw = dateValues.find((v) => v.startsWith('ge'))
  const leRaw = dateValues.find((v) => v.startsWith('le'))
  if (!geRaw) return { ok: false, mensaje: 'Debe ingresar el parámetro date (ge)' }
  if (!leRaw) return { ok: false, mensaje: 'Debe ingresar el parámetro date (le)' }
  const dateGe = geRaw.slice(2)
  const dateLe = leRaw.slice(2)
  if (!FECHA_RE.test(dateGe)) return { ok: false, mensaje: 'El parámetro date (ge) no tiene un formato de fecha válido' }
  if (!FECHA_RE.test(dateLe)) return { ok: false, mensaje: 'El parámetro date (le) no tiene un formato de fecha válido' }
  if (new Date(dateLe).getTime() < new Date(dateGe).getTime()) {
    return { ok: false, mensaje: 'El parámetro date (le) no puede ser anterior a date (ge)' }
  }

  const appointmentTypeRaw = params.get('appointment-type')
  if (!appointmentTypeRaw) return { ok: false, mensaje: 'Debe ingresar el parámetro appointment-type' }
  const appointmentTypes = appointmentTypeRaw.split(',').map((t) => t.trim()).filter(Boolean)

  const planPrefijo = params.get('planPrefijo')
  if (!planPrefijo) return { ok: false, mensaje: 'Debe ingresar el parámetro planPrefijo' }

  const planNombre = params.get('planNombre')
  if (!planNombre) return { ok: false, mensaje: 'Debe ingresar el parámetro planNombre' }

  const horaDesdeRaw = params.get('horaDesde')
  if (!horaDesdeRaw) return { ok: false, mensaje: 'Debe ingresar el parámetro horaDesde' }
  const horaDesde = Number(horaDesdeRaw)
  if (!Number.isInteger(horaDesde) || horaDesde < 0) return { ok: false, mensaje: 'El parámetro horaDesde no es válido' }

  const horaHastaRaw = params.get('horaHasta')
  if (!horaHastaRaw) return { ok: false, mensaje: 'Debe ingresar el parámetro horaHasta' }
  const horaHastaParsed = Number(horaHastaRaw)
  if (!Number.isInteger(horaHastaParsed) || horaHastaParsed < horaDesde) {
    return { ok: false, mensaje: 'El parámetro horaHasta no es válido' }
  }
  // Pedido explícito: 1439 (23:59) representa "hasta fin del día" — se trata
  // como 1440 para que un slot cuyo fin cae justo a la medianoche entre.
  const horaHasta = horaHastaParsed >= 1439 ? 1440 : horaHastaParsed

  const specialty = params.get('specialty')
  if (!specialty) return { ok: false, mensaje: 'Debe ingresar el parámetro specialty' }

  const sortRaw = params.get('_sort')
  if (!sortRaw) return { ok: false, mensaje: 'Debe ingresar el parámetro _sort' }
  const sortDesc = sortRaw === '-date'

  const countRaw = params.get('_count')
  let count: number | null = null
  if (countRaw) {
    const n = Number(countRaw)
    if (Number.isInteger(n) && n > 0) count = n
  }

  return {
    ok: true,
    entrada: {
      urlOriginal: urlStr,
      cuit,
      locationId,
      dateGe,
      dateLe,
      appointmentTypes,
      planPrefijo,
      planNombre,
      horaDesde,
      horaHasta,
      specialty,
      sortDesc,
      count,
      plan: params.get('plan'),
    },
  }
}

// --------------------------------------------------------------------
// Matching de specialty: código OSDE (hasta 4 dígitos) o SNOMED (7+)
// --------------------------------------------------------------------

type EspecialidadDelProfesional = { codigoOsde: number; nombre: string; snomedCode: string | null }

function matchSpecialty(
  valor: string,
  especialidadesDelProfesional: EspecialidadDelProfesional[],
): { nombre: string } | null {
  if (!/^\d+$/.test(valor)) return null

  if (valor.length <= 4) {
    const codigo = Number(valor)
    const match = especialidadesDelProfesional.find((e) => e.codigoOsde === codigo)
    return match ? { nombre: match.nombre } : null
  }

  if (valor.length >= 7) {
    // Varios códigos OSDE del profesional pueden compartir el mismo SNOMED —
    // alcanza con que cualquiera matchee. Se toma el primero (orden estable
    // por codigoOsde ascendente, ver fetch).
    const match = especialidadesDelProfesional.find((e) => e.snomedCode === valor)
    return match ? { nombre: match.nombre } : null
  }

  // 5-6 dígitos: ni formato OSDE (<=4) ni SNOMED (7+) — la spec no define
  // este rango, se trata como "no coincide" en vez de inventar una regla.
  return null
}

// --------------------------------------------------------------------
// Ocupación en vivo: un turno vigente pisa un slot
// --------------------------------------------------------------------

function pisaTurnoVigente(
  slot: { inicio: string; fin: string },
  turnos: Array<{ fecha_hora: string; duracion_min: number | null }>,
  duracionDefaultMin: number,
): boolean {
  const slotStart = new Date(slot.inicio).getTime()
  const slotEnd = new Date(slot.fin).getTime()
  return turnos.some((t) => {
    const tStart = new Date(t.fecha_hora).getTime()
    const tEnd = tStart + (t.duracion_min ?? duracionDefaultMin) * 60000
    return slotStart < tEnd && slotEnd > tStart
  })
}

// Minutos transcurridos desde las 00:00 ART del día de `inicioSlot` hasta
// `momento` — nunca `momento.getHours()*60+getMinutes()` directo, porque eso
// rompe el caso límite "fin exactamente a medianoche del día siguiente"
// (daría 0 en vez de 1440).
function minutoArtDesdeInicioDeDia(momento: Date, inicioSlot: Date): number {
  const diaStr = format(toZonedTime(inicioSlot, ARGENTINA_TZ), 'yyyy-MM-dd')
  const inicioDiaArt = fromZonedTime(`${diaStr}T00:00:00`, ARGENTINA_TZ)
  return Math.round((momento.getTime() - inicioDiaArt.getTime()) / 60000)
}

function dentroDeHorario(slot: { inicio: Date; fin: Date }, horaDesde: number, horaHasta: number): boolean {
  const inicioMin = minutoArtDesdeInicioDeDia(slot.inicio, slot.inicio)
  const finMin = minutoArtDesdeInicioDeDia(slot.fin, slot.inicio)
  return inicioMin >= horaDesde && finMin <= horaHasta
}

// --------------------------------------------------------------------
// Construcción del Appointment resource por slot
// --------------------------------------------------------------------

type DatosParaAppointment = {
  slot: { id: number; inicio: string; fin: string; modalidad: string; created_at: string }
  entrada: EntradaParseada
  especialidadNombre: string
  cuit: string
  nombreCompleto: string
  prefijo: string
  emailProfesional: string | null
  sucursalId: string
  direccionCompleta: string | null
  telefonoSede: string | null
  emailSede: string | null
  providerCodigo: string
  origin: string
}

function buildAppointmentEntry(d: DatosParaAppointment) {
  const { slot, entrada } = d
  const inicio = new Date(slot.inicio)
  const fin = new Date(slot.fin)
  const minutesDuration = Math.round((fin.getTime() - inicio.getTime()) / 60000)

  // Solo AMB está soportado hoy (VR fuera de alcance mientras
  // osde_vr_habilitado sea false) — si algún día se habilita VR, este
  // bloque necesita su propia definición FHIR confirmada con OSDE, no
  // asumida acá.
  const appointmentType =
    slot.modalidad === 'AMB'
      ? {
          coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' }],
          text: 'Turno Presencial',
        }
      : {
          coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: slot.modalidad, display: slot.modalidad }],
          text: slot.modalidad,
        }

  const telecomPrestador = buildTelecom({ email: d.emailProfesional })
  const telecomSede = buildTelecom({ telefono: d.telefonoSede, email: d.emailSede })

  const contained: Record<string, unknown>[] = [
    {
      resourceType: 'Practitioner',
      id: 'prestador',
      identifier: [{ system: 'http://www.afip.gob.ar/cuit', value: d.cuit }],
      name: [{ text: d.nombreCompleto, prefix: [d.prefijo] }],
      ...(telecomPrestador ? { telecom: telecomPrestador } : {}),
    },
    {
      resourceType: 'Location',
      id: 'consultorio',
      identifier: [{ system: 'http://osde.com.ar/consultorio', value: d.sucursalId }],
      ...(telecomSede ? { telecom: telecomSede } : {}),
      address: { text: d.direccionCompleta ?? '' },
    },
  ]

  const extension: Record<string, unknown>[] = [
    ...(entrada.plan ? [{ url: 'http://osde.com.ar/plan', valueCode: entrada.plan }] : []),
    { url: 'http://osde.com.ar/planprefijo', valueCode: entrada.planPrefijo },
    { url: 'http://osde.com.ar/plannombre', valueCode: entrada.planNombre },
    {
      url: 'http://osde.com.ar/network-reference',
      valueReference: { reference: `Organization/${d.providerCodigo}` },
    },
  ]

  const id = String(slot.id)

  return {
    fullUrl: `${d.origin}/Appointment/${id}`,
    resource: {
      resourceType: 'Appointment',
      id,
      meta: { versionId: '1', lastUpdated: isoArtConMs(new Date()) },
      contained,
      status: 'proposed',
      specialty: [{ coding: [{ code: entrada.specialty, display: d.especialidadNombre }] }],
      appointmentType,
      start: isoArtSinMs(inicio),
      end: isoArtSinMs(fin),
      minutesDuration,
      created: isoArtSinMs(new Date(slot.created_at)),
      participant: [
        { actor: { reference: '#prestador', display: d.nombreCompleto }, status: 'needs-action' },
        { actor: { reference: '#consultorio', display: d.direccionCompleta ?? '' }, status: 'needs-action' },
      ],
      requestedPeriod: [{ start: entrada.dateGe, end: entrada.dateLe }],
      extension,
    },
    search: { mode: 'match' },
  }
}

// --------------------------------------------------------------------
// Handler
// --------------------------------------------------------------------

export async function POST(req: NextRequest) {
  try {
    const auth = requireOsdeAuth(req)
    if (!auth.ok) return conNoStore(auth.response)

    const body = await req.json().catch(() => null)
    if (!body || body.resourceType !== 'Bundle' || body.type !== 'batch' || !Array.isArray(body.entry)) {
      return badRequest('El body debe ser un Bundle de tipo batch')
    }

    const { vrHabilitado, providerCodigo, disponibilidadesMaxEntries, disponibilidadesMaxDias } = await getOsdeConfig()

    if (body.entry.length > disponibilidadesMaxEntries) {
      return badRequest(`El Bundle tiene más entries que el máximo permitido (${disponibilidadesMaxEntries})`)
    }

    const entradas: EntradaParseada[] = []
    for (const e of body.entry) {
      const method = e?.request?.method
      const urlStr = e?.request?.url
      if (method !== 'GET' || typeof urlStr !== 'string') {
        return badRequest('Cada entry debe tener request.method "GET" y request.url')
      }
      const resultado = parseEntry(urlStr)
      if (!resultado.ok) return badRequest(resultado.mensaje)

      const dias = (new Date(resultado.entrada.dateLe).getTime() - new Date(resultado.entrada.dateGe).getTime()) / 86_400_000
      if (dias > disponibilidadesMaxDias) {
        return badRequest(`El rango de fechas (date) supera el máximo permitido de ${disponibilidadesMaxDias} días`)
      }

      entradas.push(resultado.entrada)
    }

    // ------------------------------------------------------------
    // Pre-fetch batcheado para todo el Bundle — evita N+1 por entry.
    // ------------------------------------------------------------
    const db = serviceClient()

    const cuits = Array.from(new Set(entradas.map((e) => e.cuit)))
    const { data: profesionales, error: errProf } = await db
      .from('osde_profesionales')
      .select('profesional_id, cuit, prefijo, duracion_min')
      .in('cuit', cuits)
      .eq('habilitado', true)
    if (errProf) throw new Error('No se pudo leer osde_profesionales')

    const profPorCuit = new Map((profesionales ?? []).map((p) => [p.cuit, p]))
    const profesionalIds = (profesionales ?? []).map((p) => p.profesional_id)

    const [
      { data: profiles, error: errProfiles },
      { data: osdeSucursalesRows, error: errOsdeSuc },
      { data: profEspecialidadesRows, error: errProfEsp },
      { data: planesRows, error: errPlanes },
    ] = profesionalIds.length
      ? await Promise.all([
          db.from('profiles').select('id, nombre, apellido, email').in('id', profesionalIds),
          db.from('osde_sucursales').select('sucursal_id, profesional_id, telefono, email').in('profesional_id', profesionalIds).eq('habilitado', true),
          db.from('osde_profesional_especialidades').select('profesional_id, codigo_osde').in('profesional_id', profesionalIds),
          db.from('osde_profesional_planes').select('profesional_id, plan_prefijo, plan_nombre').in('profesional_id', profesionalIds),
        ])
      : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }]

    if (errProfiles) throw new Error('No se pudo leer profiles')
    if (errOsdeSuc) throw new Error('No se pudo leer osde_sucursales')
    if (errProfEsp) throw new Error('No se pudo leer osde_profesional_especialidades')
    if (errPlanes) throw new Error('No se pudo leer osde_profesional_planes')

    const profilePorId = new Map((profiles ?? []).map((p) => [p.id, p]))

    // location.identifier solo tiene sentido si parsea como uuid — evita
    // pasarle basura a una columna uuid y que PostgREST devuelva error de
    // cast en vez de "no encontrado".
    const sucursalIdsPedidos = Array.from(new Set(entradas.map((e) => e.locationId).filter((id) => UUID_RE.test(id))))
    const { data: sucursalesRows, error: errSucursales } = sucursalIdsPedidos.length
      ? await db.from('sucursales').select('id, direccion, es_online, activo').in('id', sucursalIdsPedidos).eq('activo', true)
      : { data: [], error: null }
    if (errSucursales) throw new Error('No se pudo leer sucursales')
    const sucursalRealPorId = new Map((sucursalesRows ?? []).map((s) => [s.id, s]))

    const osdeSucursalPorClave = new Map(
      (osdeSucursalesRows ?? []).map((s) => [`${s.profesional_id}|${s.sucursal_id}`, s]),
    )

    const codigosOsdePedidos = Array.from(new Set((profEspecialidadesRows ?? []).map((p) => p.codigo_osde)))
    const { data: especialidadesRows, error: errEspecialidades } = codigosOsdePedidos.length
      ? await db.from('osde_especialidades').select('codigo_osde, nombre, snomed_code').in('codigo_osde', codigosOsdePedidos).eq('activo', true).order('codigo_osde', { ascending: true })
      : { data: [], error: null }
    if (errEspecialidades) throw new Error('No se pudo leer osde_especialidades')
    const especialidadPorCodigo = new Map((especialidadesRows ?? []).map((e) => [e.codigo_osde, e]))

    const especialidadesPorProfesional = new Map<string, EspecialidadDelProfesional[]>()
    for (const row of profEspecialidadesRows ?? []) {
      const esp = especialidadPorCodigo.get(row.codigo_osde)
      if (!esp) continue
      const lista = especialidadesPorProfesional.get(row.profesional_id) ?? []
      lista.push({ codigoOsde: esp.codigo_osde, nombre: esp.nombre, snomedCode: esp.snomed_code })
      especialidadesPorProfesional.set(row.profesional_id, lista)
    }
    // Orden determinístico (codigoOsde ascendente) para que, cuando varios
    // códigos OSDE del profesional comparten el mismo SNOMED, "el primero
    // que matchea" sea siempre el mismo en cualquier corrida.
    for (const lista of Array.from(especialidadesPorProfesional.values())) {
      lista.sort((a, b) => a.codigoOsde - b.codigoOsde)
    }

    const planesPorProfesional = new Map<string, Array<{ plan_prefijo: string; plan_nombre: string | null }>>()
    for (const row of planesRows ?? []) {
      const lista = planesPorProfesional.get(row.profesional_id) ?? []
      lista.push({ plan_prefijo: row.plan_prefijo, plan_nombre: row.plan_nombre })
      planesPorProfesional.set(row.profesional_id, lista)
    }

    const origin = new URL(req.url).origin
    const ahora = new Date()

    // ------------------------------------------------------------
    // Resolución por entry (en orden) — total:0 ante cualquier
    // mismatch de negocio, nunca 404 ni error.
    // ------------------------------------------------------------
    const entriesSalida: Array<{ resource: unknown; response: { status: string } }> = []

    for (const entrada of entradas) {
      const searchsetVacio = () => ({
        resourceType: 'Bundle',
        id: crypto.randomUUID(),
        meta: { lastUpdated: isoArtConMs(ahora) },
        type: 'searchset',
        total: 0,
        link: [{ relation: 'self', url: entrada.urlOriginal }],
      })

      const prof = profPorCuit.get(entrada.cuit)
      if (!prof) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      const profile = profilePorId.get(prof.profesional_id)
      if (!profile || !prof.prefijo?.trim()) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      if (!UUID_RE.test(entrada.locationId)) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }
      const osdeSucursal = osdeSucursalPorClave.get(`${prof.profesional_id}|${entrada.locationId}`)
      const sucursalReal = sucursalRealPorId.get(entrada.locationId)
      if (!osdeSucursal || !sucursalReal) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      const especialidadMatch = matchSpecialty(entrada.specialty, especialidadesPorProfesional.get(prof.profesional_id) ?? [])
      if (!especialidadMatch) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      const planOk = (planesPorProfesional.get(prof.profesional_id) ?? []).some(
        (p) => p.plan_prefijo === entrada.planPrefijo && p.plan_nombre === entrada.planNombre,
      )
      if (!planOk) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      const modalidadesPermitidas = entrada.appointmentTypes.filter(
        (t) => MODALIDADES_VALIDAS.has(t) && (t === 'AMB' || (t === 'VR' && vrHabilitado)),
      )
      if (modalidadesPermitidas.length === 0) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      // Slots: una query por entry (no por slot).
      const { data: slotsRows, error: errSlots } = await db
        .from('osde_slots')
        .select('id, inicio, fin, modalidad, created_at')
        .eq('profesional_id', prof.profesional_id)
        .eq('sucursal_id', entrada.locationId)
        .eq('estado', 'libre')
        .in('modalidad', modalidadesPermitidas)
        .gt('inicio', ahora.toISOString())
        .gte('inicio', entrada.dateGe)
        .lte('inicio', entrada.dateLe)
      if (errSlots) throw new Error('No se pudo leer osde_slots')

      // Revalidación en vivo: una sola query de turnos por entry (no por
      // slot), cubriendo todo el rango pedido.
      const { data: turnosVigentes, error: errTurnos } = await db
        .from('turnos')
        .select('fecha_hora, duracion_min')
        .eq('terapeuta_id', prof.profesional_id)
        .gte('fecha_hora', entrada.dateGe)
        .lte('fecha_hora', entrada.dateLe)
        .not('estado', 'eq', ESTADO_TURNO_CANCELADO)
      if (errTurnos) throw new Error('No se pudo leer turnos')

      let slotsFiltrados = (slotsRows ?? [])
        .filter((s) => !pisaTurnoVigente(s, turnosVigentes ?? [], prof.duracion_min))
        .filter((s) => dentroDeHorario({ inicio: new Date(s.inicio), fin: new Date(s.fin) }, entrada.horaDesde, entrada.horaHasta))

      slotsFiltrados = slotsFiltrados.sort((a, b) => {
        const diff = new Date(a.inicio).getTime() - new Date(b.inicio).getTime()
        return entrada.sortDesc ? -diff : diff
      })

      if (entrada.count !== null) slotsFiltrados = slotsFiltrados.slice(0, entrada.count)

      if (slotsFiltrados.length === 0) {
        entriesSalida.push({ resource: searchsetVacio(), response: { status: '200 OK' } })
        continue
      }

      const nombreCompleto = apellidoNombre(profile.apellido, profile.nombre)
      const entriesAppointment = slotsFiltrados.map((slot) =>
        buildAppointmentEntry({
          slot,
          entrada,
          especialidadNombre: especialidadMatch.nombre,
          cuit: prof.cuit,
          nombreCompleto,
          prefijo: prof.prefijo,
          emailProfesional: profile.email,
          sucursalId: entrada.locationId,
          direccionCompleta: sucursalReal.direccion,
          telefonoSede: osdeSucursal.telefono,
          emailSede: osdeSucursal.email,
          providerCodigo,
          origin,
        }),
      )

      entriesSalida.push({
        resource: {
          resourceType: 'Bundle',
          id: crypto.randomUUID(),
          meta: { lastUpdated: isoArtConMs(ahora) },
          type: 'searchset',
          total: entriesAppointment.length,
          link: [{ relation: 'self', url: entrada.urlOriginal }],
          entry: entriesAppointment,
        },
        response: { status: '200 OK' },
      })
    }

    return conNoStore(
      NextResponse.json({
        resourceType: 'Bundle',
        id: crypto.randomUUID(),
        type: 'batch-response',
        link: [{ relation: 'self', url: req.url }],
        entry: entriesSalida,
      }),
    )
  } catch {
    console.error('[osde/disponibilidades] error inesperado')
    return conNoStore(osdeError(req, 500, 'Error interno'))
  }
}
