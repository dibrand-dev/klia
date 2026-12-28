// Enganche entre las acciones normales de Klia (cancelar un turno, marcarlo
// "En consultorio"/"Atendido") y la cola osde_outbox. Pensado para llamarse
// desde las rutas existentes (api/turnos/estado, api/turnos/estado-atencion)
// con un único await extra — nunca lanza, para que un problema acá no rompa
// la acción real que el profesional está haciendo en Klia.

import { serviceClient } from '@/lib/supabase/service'
import { enqueueOsde } from '@/lib/osde/outbox'

// Un turno cancelado por OSDE (osde_turnos.cancelado_at ya seteado por
// PUT cancelarturno) no se vuelve a notificar — si no, Klia y OSDE se
// avisarían la cancelación uno al otro en loop.
export async function onTurnoCancelado(turnoId: string): Promise<void> {
  try {
    const db = serviceClient()
    const { data: osdeTurno, error } = await db.from('osde_turnos').select('id, cancelado_at').eq('turno_id', turnoId).maybeSingle()
    if (error) {
      console.error('[osde/hooks] error leyendo osde_turnos en onTurnoCancelado')
      return
    }
    if (!osdeTurno || osdeTurno.cancelado_at !== null) return

    await enqueueOsde(db, osdeTurno.id, 'cancelar', { motivo: 'prov' })
  } catch {
    console.error('[osde/hooks] error encolando cancelación OSDE')
  }
}

// 'en_consultorio' y 'atendido' mapean los dos al mismo status 'arrived' de
// OSDE (no tiene un status propio para "atendido" — solo arrived/noshow).
// 'ausente' NO dispara nada acá a propósito: el job nocturno de noshow es
// quien decide eso (ver pendientes en el resumen final sobre el caso de
// marcar "Ausente" a mano durante el día).
export async function onTurnoPresencia(turnoId: string, estadoAtencion: string): Promise<void> {
  if (estadoAtencion !== 'en_consultorio' && estadoAtencion !== 'atendido') return
  try {
    const db = serviceClient()
    const { data: osdeTurno, error } = await db.from('osde_turnos').select('id, cancelado_at').eq('turno_id', turnoId).maybeSingle()
    if (error) {
      console.error('[osde/hooks] error leyendo osde_turnos en onTurnoPresencia')
      return
    }
    if (!osdeTurno || osdeTurno.cancelado_at !== null) return

    await enqueueOsde(db, osdeTurno.id, 'presentismo', { status: 'arrived' })
  } catch {
    console.error('[osde/hooks] error encolando presentismo OSDE')
  }
}
