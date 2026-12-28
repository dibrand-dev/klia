// Lógica del job nocturno de noshow — separada del route.ts para poder
// testearla con un `db` fake, inyectando `ahora` en vez de usar
// `new Date()` directo.

import { format } from 'date-fns'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'
import type { serviceClient } from '@/lib/supabase/service'
import { enqueueOsde } from '@/lib/osde/outbox'

export type ResultadoNoshow = { candidatos: number; encolados: number; errores: number }

export async function procesarNoshowDeHoy(db: ReturnType<typeof serviceClient>, ahora: Date): Promise<ResultadoNoshow> {
  const ahoraArt = toZonedTime(ahora, ARGENTINA_TZ)
  const hoyStr = format(ahoraArt, 'yyyy-MM-dd')
  const desde = fromZonedTime(`${hoyStr}T00:00:00`, ARGENTINA_TZ)
  const hasta = fromZonedTime(`${hoyStr}T23:59:59.999`, ARGENTINA_TZ)

  // Turnos OSDE vigentes (no cancelados por OSDE) — primero esto, para
  // acotar la query de turnos a solo esos ids en vez de traer toda la
  // agenda del día de todos los profesionales.
  const { data: osdeTurnosActivos, error: errOsdeTurnos } = await db.from('osde_turnos').select('id, turno_id').is('cancelado_at', null)
  if (errOsdeTurnos) throw new Error('No se pudo leer osde_turnos')
  if (!osdeTurnosActivos || osdeTurnosActivos.length === 0) {
    return { candidatos: 0, encolados: 0, errores: 0 }
  }

  const osdeTurnoIdPorTurnoId = new Map(osdeTurnosActivos.map((o: { id: string; turno_id: string }) => [o.turno_id, o.id]))

  // 'pendiente'/'confirmado' = "sigue sin resolverse". .in() positivo a
  // propósito, no .not(...,'in',...): ese patrón ya salió fragile en este
  // módulo (ver ESTADO_TURNO_CANCELADO en booking/slots.ts).
  const { data: turnosDeHoy, error: errTurnos } = await db
    .from('turnos')
    .select('id')
    .in(
      'id',
      osdeTurnosActivos.map((o: { id: string; turno_id: string }) => o.turno_id),
    )
    .gte('fecha_hora', desde.toISOString())
    .lte('fecha_hora', hasta.toISOString())
    .in('estado', ['pendiente', 'confirmado'])
  if (errTurnos) throw new Error('No se pudo leer turnos')

  let encolados = 0
  let errores = 0
  for (const turno of (turnosDeHoy ?? []) as Array<{ id: string }>) {
    const osdeTurnoId = osdeTurnoIdPorTurnoId.get(turno.id)
    if (!osdeTurnoId) continue
    try {
      // Idempotente: enqueueOsde no toca nada si ya hay un presentismo
      // 'enviado' para este turno (ej. ya se mandó 'arrived' durante el
      // día) — nunca pisa un "sí vino" con un "noshow" falso.
      await enqueueOsde(db, osdeTurnoId, 'presentismo', { status: 'noshow' })
      encolados++
    } catch {
      console.error('[osde/noshow] error encolando un turno')
      errores++
    }
  }

  return { candidatos: (turnosDeHoy ?? []).length, encolados, errores }
}
