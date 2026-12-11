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

export type ResultadoGeneracion = { insertados: number; retirados: number; reactivados: number }

type SedePublicable = { sucursalId: string; modalidad: 'AMB' | 'VR' }

const LOTE = 500

// Genera/reconcilia los slots OSDE de un profesional para el horizonte
// [hoy, hoy + dias_publicacion] (hora ART). Idempotente: correrlo dos veces
// seguidas con el mismo `ahora` no cambia nada la segunda vez.
//
// Nunca toca filas 'ocupado' (las gestiona insertarturno/cancelarturno). Un
// solape entre sedes distintas del mismo profesional no se resuelve acá —
// lo valida insertarturno al momento de reservar.
export async function generarSlotsProfesional(
  profesionalId: string,
  opts: { ahora?: Date } = {},
): Promise<ResultadoGeneracion> {
  const resultado = await procesar(profesionalId, opts.ahora ?? new Date())

  // Solo se llega acá si procesar() no lanzó — una falla real (ej. Google
  // Calendar caído) NO actualiza slots_generados_at, para que este
  // profesional quede "atrasado" y se reintente en la próxima corrida del
  // cron en vez de esperar a que le toque el turno de nuevo en el orden
  // ASC NULLS FIRST.
  const db = serviceClient()
  await db
    .from('osde_profesionales')
    .update({ slots_generados_at: new Date().toISOString() })
    .eq('profesional_id', profesionalId)

  return resultado
}

async function procesar(profesionalId: string, ahora: Date): Promise<ResultadoGeneracion> {
  const vacio: ResultadoGeneracion = { insertados: 0, retirados: 0, reactivados: 0 }
  const db = serviceClient()

  const { data: osdeProfesional } = await db
    .from('osde_profesionales')
    .select('profesional_id, habilitado, duracion_min, dias_publicacion')
    .eq('profesional_id', profesionalId)
    .eq('habilitado', true)
    .maybeSingle()

  if (!osdeProfesional) return vacio

  // Sedes candidatas: osde_sucursales habilitadas. El filtro real (activo,
  // dirección, VR según el flag) se aplica más abajo, sobre `sucursales`.
  const { data: osdeSucursales } = await db
    .from('osde_sucursales')
    .select('sucursal_id')
    .eq('profesional_id', profesionalId)
    .eq('habilitado', true)

  if (!osdeSucursales || osdeSucursales.length === 0) return vacio

  const { vrHabilitado } = await getOsdeConfig()

  const sucursalIds = osdeSucursales.map((s) => s.sucursal_id)
  const { data: sucursalesRows } = await db
    .from('sucursales')
    .select('id, direccion, es_online, activo')
    .in('id', sucursalIds)
    .eq('activo', true)

  // VR (online) detrás de osde_vr_habilitado — acordado con OSDE como fuera
  // de alcance por ahora. En false (default), nunca se generan slots para
  // sedes online; cualquier slot VR 'libre' que ya exista deja de aparecer
  // en slotsCalculados y la reconciliación de más abajo lo retira solo
  // (nunca toca 'ocupado'). Por eso NO hay un early-return acá si `sedes`
  // queda vacío: hace falta seguir hasta la reconciliación para que ese
  // retiro pase, incluso si el profesional solo tenía sedes VR.
  const sedes: SedePublicable[] = (sucursalesRows ?? [])
    .filter((s) => (vrHabilitado ? (s.es_online || !!s.direccion) : (!s.es_online && !!s.direccion)))
    .map((s) => ({ sucursalId: s.id, modalidad: s.es_online ? 'VR' : 'AMB' }))

  const { data: profileRow } = await db
    .from('profiles')
    .select('id, agenda_hora_inicio, agenda_hora_fin, horarios_por_dia, feriados_nacionales, feriados_provinciales, provincia, booking_tiempo_entre, booking_anticipacion_minutos')
    .eq('id', profesionalId)
    .single()

  if (!profileRow) throw new Error('profesional sin fila en profiles')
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
  // para todas las sedes y días (no una query por día).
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
  const { data: existentes } = await db
    .from('osde_slots')
    .select('id, sucursal_id, inicio, estado')
    .eq('profesional_id', profesionalId)
    .gte('inicio', horizonStart.toISOString())
    .lte('inicio', horizonEnd.toISOString())

  const porClave = new Map((existentes ?? []).map((e) => [`${e.sucursal_id}|${e.inicio}`, e]))
  const calculadosPorClave = new Map(slotsCalculados.map((s) => [`${s.sucursalId}|${s.inicio.toISOString()}`, s]))

  const filasUpsert: Array<{ profesional_id: string; sucursal_id: string; inicio: string; fin: string; modalidad: string; estado: string }> = []
  let nuevos = 0
  let reactivados = 0

  for (const [clave, s] of Array.from(calculadosPorClave.entries())) {
    const existente = porClave.get(clave)
    if (existente?.estado === 'ocupado') continue // nunca se toca

    if (!existente) nuevos++
    else if (existente.estado === 'retirado') reactivados++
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
  for (const [clave, existente] of Array.from(porClave.entries())) {
    if (existente.estado !== 'libre') continue // nunca 'ocupado'; 'retirado' ya está retirado
    if (!calculadosPorClave.has(clave)) idsRetirar.push(existente.id)
  }

  for (let i = 0; i < filasUpsert.length; i += LOTE) {
    const lote = filasUpsert.slice(i, i + LOTE)
    await db.from('osde_slots').upsert(lote, { onConflict: 'profesional_id,sucursal_id,inicio' })
  }

  for (let i = 0; i < idsRetirar.length; i += LOTE) {
    const lote = idsRetirar.slice(i, i + LOTE)
    await db.from('osde_slots').update({ estado: 'retirado', updated_at: new Date().toISOString() }).in('id', lote)
  }

  // Housekeeping: borrar slots viejos (más de 1 día vencidos) que no estén
  // 'ocupado' — nunca se toca el historial de turnos reales.
  const haceUnDia = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  await db.from('osde_slots')
    .delete()
    .eq('profesional_id', profesionalId)
    .lt('fin', haceUnDia)
    .neq('estado', 'ocupado')

  return { insertados: nuevos, retirados: idsRetirar.length, reactivados }
}
