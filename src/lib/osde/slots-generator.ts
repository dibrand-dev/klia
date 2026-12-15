import { addDays, format } from 'date-fns'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'
import { serviceClient } from '@/lib/supabase/service'
import { getOsdeConfig } from '@/lib/osde/config'
import {
  calcularSlotsLibres,
  obtenerEventosOcupados,
  precargarOcupacion,
  type PerfilParaSlots,
  type EventosOcupadosGoogle,
  type OcupacionPrecargada,
} from '@/lib/booking/slots'

// Por sede: cuántos slots calculó calcularSlotsLibres para el horizonte
// completo, y cuántos se retirarían/reactivarían en la reconciliación. Sin
// datos personales (solo sucursal_id/modalidad/cantidades) — pensado para
// exponerse tal cual en la respuesta del cron.
export type DetalleSede = {
  sucursalId: string
  modalidad: 'AMB' | 'VR'
  calculados: number
  retirarian: number
  reactivarian: number
}

export type ResultadoGeneracion = {
  insertados: number
  retirados: number
  reactivados: number
  // Motivo por el que esta corrida se salteó el retiro (guard de
  // seguridad) — ausente si se retiró con normalidad (o no había nada que
  // retirar). Si está presente, generarSlotsProfesional tampoco actualiza
  // slots_generados_at, para que se reintente en la próxima corrida del
  // cron en vez de darlo por procesado.
  omitido?: string
  calculadosPorSede: DetalleSede[]
}

type SedePublicable = { sucursalId: string; modalidad: 'AMB' | 'VR' }

// Única forma de armar la clave de reconciliación (sucursal_id + inicio).
// PostgREST devuelve una columna timestamptz como string con offset (ej.
// "2026-12-15T12:00:00+00:00"), que NO es igual, carácter a carácter, a
// `Date.toISOString()` (ej. "2026-12-15T12:00:00.000Z") aunque representen
// el mismo instante. Comparar las claves tal cual venían (una ya-string de
// la fila existente, la otra recién pasada por toISOString() del lado
// calculado) hacía que NINGUNA fila existente matcheara con su slot
// calculado — insertando y retirando de más en cada corrida. Siempre pasar
// `inicio` por `new Date(...).toISOString()` antes de armar la clave, de
// los dos lados, para no volver a divergir.
export function claveSlot(sucursalId: string, inicio: string | Date): string {
  const iso = inicio instanceof Date ? inicio.toISOString() : new Date(inicio).toISOString()
  return `${sucursalId}|${iso}`
}

const LOTE = 500
// Umbral del guard de seguridad: si la reconciliación retiraría más de esta
// proporción de los slots 'libre' actuales del profesional, se desconfía
// del cálculo y no se retira nada (ver comentario junto al guard, más
// abajo, sobre por qué no aplica con sedes.length === 0).
const PROPORCION_MAX_RETIRO = 0.5

// Genera/reconcilia los slots OSDE de un profesional para el horizonte
// [hoy, hoy + dias_publicacion] (hora ART). Idempotente: correrlo dos veces
// seguidas con el mismo `ahora` no cambia nada la segunda vez.
//
// Nunca toca filas 'ocupado' (las gestiona insertarturno/cancelarturno). Un
// solape entre sedes distintas del mismo profesional no se resuelve acá —
// lo valida insertarturno al momento de reservar.
export async function generarSlotsProfesional(
  profesionalId: string,
  opts: { ahora?: Date; dryRun?: boolean } = {},
): Promise<ResultadoGeneracion> {
  const dryRun = opts.dryRun ?? false
  const resultado = await procesar(profesionalId, opts.ahora ?? new Date(), dryRun)

  // Solo se llega acá si procesar() no lanzó — una falla real (ej. Google
  // Calendar caído, un error de lectura) NO actualiza slots_generados_at,
  // para que este profesional quede "atrasado" y se reintente en la
  // próxima corrida del cron en vez de esperar a que le toque el turno de
  // nuevo en el orden ASC NULLS FIRST. Un dry run, o una corrida que se
  // salteó el retiro por el guard de seguridad (resultado.omitido), se
  // tratan igual: no se dio por procesado de verdad.
  if (!dryRun && !resultado.omitido) {
    const db = serviceClient()
    await db
      .from('osde_profesionales')
      .update({ slots_generados_at: new Date().toISOString() })
      .eq('profesional_id', profesionalId)
  }

  return resultado
}

async function procesar(profesionalId: string, ahora: Date, dryRun: boolean): Promise<ResultadoGeneracion> {
  const vacio: ResultadoGeneracion = { insertados: 0, retirados: 0, reactivados: 0, calculadosPorSede: [] }
  const db = serviceClient()

  const { data: osdeProfesional, error: errorOsdeProfesional } = await db
    .from('osde_profesionales')
    .select('profesional_id, habilitado, duracion_min, dias_publicacion')
    .eq('profesional_id', profesionalId)
    .eq('habilitado', true)
    .maybeSingle()

  if (errorOsdeProfesional) throw new Error('No se pudo leer la configuración OSDE del profesional')
  if (!osdeProfesional) return vacio

  // Sedes candidatas: osde_sucursales habilitadas. El filtro real (activo,
  // dirección, VR según el flag) se aplica más abajo, sobre `sucursales`.
  const { data: osdeSucursales, error: errorOsdeSucursales } = await db
    .from('osde_sucursales')
    .select('sucursal_id')
    .eq('profesional_id', profesionalId)
    .eq('habilitado', true)

  if (errorOsdeSucursales) throw new Error('No se pudo leer las sedes OSDE del profesional')
  if (!osdeSucursales || osdeSucursales.length === 0) return vacio

  const { vrHabilitado } = await getOsdeConfig()

  const sucursalIds = osdeSucursales.map((s) => s.sucursal_id)
  const { data: sucursalesRows, error: errorSucursales } = await db
    .from('sucursales')
    .select('id, direccion, es_online, activo')
    .in('id', sucursalIds)
    .eq('activo', true)

  if (errorSucursales) throw new Error('No se pudo leer las sucursales del profesional')

  // VR (online) detrás de osde_vr_habilitado — acordado con OSDE como fuera
  // de alcance por ahora. En false (default), nunca se generan slots para
  // sedes online; cualquier slot VR 'libre' que ya exista deja de aparecer
  // en slotsCalculados y la reconciliación de más abajo lo retira solo
  // (nunca toca 'ocupado'). Por eso NO hay un early-return acá si `sedes`
  // queda vacío: hace falta seguir hasta la reconciliación para que ese
  // retiro pase, incluso si el profesional solo tenía sedes VR — y el guard
  // de seguridad de más abajo deliberadamente no aplica en ese caso (ver
  // comentario junto al guard).
  const sedes: SedePublicable[] = (sucursalesRows ?? [])
    .filter((s) => (vrHabilitado ? (s.es_online || !!s.direccion) : (!s.es_online && !!s.direccion)))
    .map((s) => ({ sucursalId: s.id, modalidad: s.es_online ? 'VR' : 'AMB' }))

  const { data: profileRow, error: errorProfile } = await db
    .from('profiles')
    .select('id, agenda_hora_inicio, agenda_hora_fin, horarios_por_dia, feriados_nacionales, feriados_provinciales, provincia, booking_tiempo_entre, booking_anticipacion_minutos')
    .eq('id', profesionalId)
    .single()

  if (errorProfile || !profileRow) throw new Error('profesional sin fila en profiles')
  const profile = profileRow as PerfilParaSlots

  // Horizonte: hoy .. hoy + dias_publicacion (ambos extremos inclusive), en
  // hora ART.
  const hoyArt = toZonedTime(ahora, ARGENTINA_TZ)
  const dias: string[] = []
  for (let i = 0; i <= osdeProfesional.dias_publicacion; i++) {
    dias.push(format(addDays(hoyArt, i), 'yyyy-MM-dd'))
  }

  const horizonStart = fromZonedTime(`${dias[0]}T00:00:00`, ARGENTINA_TZ)
  const horizonEnd = fromZonedTime(`${dias[dias.length - 1]}T23:59:59`, ARGENTINA_TZ)

  // Google y turnos/entrevistas: UNA vez para todo el horizonte, reusado
  // para todas las sedes y días (no una query por día). Ambas funciones
  // lanzan ante un error real de lectura (no lo confunden con "no hay
  // nada") — no hay try/catch acá a propósito: el catch del caller (cron)
  // cuenta el error y, al no capturarlo acá, no se llega a la
  // reconciliación de abajo, así que no se escribe nada.
  const [eventosGoogle, ocupacionPrecargada]: [EventosOcupadosGoogle, OcupacionPrecargada] = await Promise.all([
    obtenerEventosOcupados(profesionalId, horizonStart, horizonEnd),
    precargarOcupacion(profesionalId, horizonStart, horizonEnd),
  ])

  type SlotCalculado = { sucursalId: string; inicio: Date; fin: Date; modalidad: 'AMB' | 'VR' }
  const slotsCalculados: SlotCalculado[] = []

  for (const sede of sedes) {
    for (const fecha of dias) {
      const libres = await calcularSlotsLibres({
        profile,
        sede: { id: sede.sucursalId },
        fecha,
        duracionMin: osdeProfesional.duracion_min,
        eventosOcupadosGoogle: eventosGoogle,
        ocupacionPrecargada,
      })
      for (const libre of libres) {
        slotsCalculados.push({ sucursalId: sede.sucursalId, inicio: libre.inicio, fin: libre.fin, modalidad: sede.modalidad })
      }
    }
  }

  // Reconciliar con lo que ya existe en osde_slots para este profesional en
  // el horizonte, por (sucursal_id, inicio) — profesional_id es constante.
  const { data: existentes, error: errorExistentes } = await db
    .from('osde_slots')
    .select('id, sucursal_id, inicio, estado')
    .eq('profesional_id', profesionalId)
    .gte('inicio', horizonStart.toISOString())
    .lte('inicio', horizonEnd.toISOString())

  if (errorExistentes) throw new Error('No se pudo leer los slots existentes del profesional')

  const porClave = new Map((existentes ?? []).map((e) => [claveSlot(e.sucursal_id, e.inicio), e]))
  const calculadosPorClave = new Map(slotsCalculados.map((s) => [claveSlot(s.sucursalId, s.inicio), s]))

  const filasUpsert: Array<{ profesional_id: string; sucursal_id: string; inicio: string; fin: string; modalidad: string; estado: string }> = []
  let nuevos = 0
  let reactivados = 0
  const reactivadosPorSede = new Map<string, number>()

  for (const [clave, s] of Array.from(calculadosPorClave.entries())) {
    const existente = porClave.get(clave)
    if (existente?.estado === 'ocupado') continue // nunca se toca

    if (!existente) {
      nuevos++
    } else if (existente.estado === 'retirado') {
      reactivados++
      reactivadosPorSede.set(s.sucursalId, (reactivadosPorSede.get(s.sucursalId) ?? 0) + 1)
    }
    // existente.estado === 'libre' → sin cambio real, pero se re-upsertea
    // igual (no-op si fin/modalidad no cambiaron).

    filasUpsert.push({
      profesional_id: profesionalId,
      sucursal_id: s.sucursalId,
      inicio: s.inicio.toISOString(),
      fin: s.fin.toISOString(),
      modalidad: s.modalidad,
      estado: 'libre',
    })
  }

  const idsRetirar: number[] = []
  const retirarianPorSede = new Map<string, number>()
  let librosActuales = 0
  for (const [clave, existente] of Array.from(porClave.entries())) {
    if (existente.estado !== 'libre') continue // nunca 'ocupado'; 'retirado' ya está retirado
    librosActuales++
    if (!calculadosPorClave.has(clave)) {
      idsRetirar.push(existente.id)
      retirarianPorSede.set(existente.sucursal_id, (retirarianPorSede.get(existente.sucursal_id) ?? 0) + 1)
    }
  }

  // Detalle por sede (sin datos personales) — unión de las sedes candidatas
  // de esta corrida con cualquier sede que ya tuviera slots 'libre' a
  // retirar (ej. una sede VR recién deshabilitada, que ya no está en
  // `sedes` pero igual aparece con calculados:0, retirarian:N).
  const calculadosPorSedeMap = new Map<string, number>()
  for (const s of slotsCalculados) {
    calculadosPorSedeMap.set(s.sucursalId, (calculadosPorSedeMap.get(s.sucursalId) ?? 0) + 1)
  }
  const modalidadPorSede = new Map<string, 'AMB' | 'VR'>(sedes.map((s) => [s.sucursalId, s.modalidad]))
  for (const sucursalId of Array.from(retirarianPorSede.keys())) {
    if (!modalidadPorSede.has(sucursalId)) modalidadPorSede.set(sucursalId, 'VR')
  }
  const calculadosPorSede: DetalleSede[] = Array.from(modalidadPorSede.entries()).map(([sucursalId, modalidad]) => ({
    sucursalId,
    modalidad,
    calculados: calculadosPorSedeMap.get(sucursalId) ?? 0,
    retirarian: retirarianPorSede.get(sucursalId) ?? 0,
    reactivarian: reactivadosPorSede.get(sucursalId) ?? 0,
  }))

  // Guard de seguridad: si el cálculo quedó sospechosamente vacío (habiendo
  // sedes publicables) o retiraría más de la mitad de los slots 'libre'
  // actuales, no se confía en el cálculo — se saltea el retiro (nunca el
  // insert/reactivación, que solo agregan disponibilidad, no la esconden) y
  // se reporta el motivo. Deliberadamente NO aplica si sedes.length === 0:
  // ese caso es legítimo (ej. profesional con sedes solo VR y el flag
  // apagado) y el retiro total de esos slots VR viejos es el comportamiento
  // esperado, no un síntoma de falla silenciosa.
  let motivoOmision: string | undefined
  if (sedes.length > 0) {
    if (slotsCalculados.length === 0) {
      motivoOmision = 'calculo_vacio: calcularSlotsLibres no devolvió ningún slot para ninguna sede/día del horizonte'
    } else if (librosActuales > 0 && idsRetirar.length > librosActuales * PROPORCION_MAX_RETIRO) {
      motivoOmision = `retiro_masivo: retiraría ${idsRetirar.length}/${librosActuales} slots libres (> ${PROPORCION_MAX_RETIRO * 100}%)`
    }
  }

  const saltearRetiro = dryRun || !!motivoOmision

  if (!dryRun) {
    for (let i = 0; i < filasUpsert.length; i += LOTE) {
      const lote = filasUpsert.slice(i, i + LOTE)
      await db.from('osde_slots').upsert(lote, { onConflict: 'profesional_id,sucursal_id,inicio' })
    }

    if (!saltearRetiro) {
      for (let i = 0; i < idsRetirar.length; i += LOTE) {
        const lote = idsRetirar.slice(i, i + LOTE)
        await db.from('osde_slots').update({ estado: 'retirado', updated_at: new Date().toISOString() }).in('id', lote)
      }
    }

    // Housekeeping: borrar slots viejos (más de 1 día vencidos) que no estén
    // 'ocupado' — nunca se toca el historial de turnos reales. Se saltea si
    // el guard disparó: si el cálculo general parece sospechoso, mejor no
    // tocar nada más en esta corrida.
    if (!motivoOmision) {
      const haceUnDia = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      await db.from('osde_slots')
        .delete()
        .eq('profesional_id', profesionalId)
        .lt('fin', haceUnDia)
        .neq('estado', 'ocupado')
    }
  }

  // En dry run se informa igual el retiro hipotético (para eso existe el
  // modo); en una corrida real con el guard disparado, se informa 0 porque
  // es lo que realmente se escribió.
  const retirados = dryRun ? idsRetirar.length : (motivoOmision ? 0 : idsRetirar.length)

  return {
    insertados: nuevos,
    retirados,
    reactivados,
    ...(motivoOmision ? { omitido: motivoOmision } : {}),
    calculadosPorSede,
  }
}
