import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export type ResultadoDesactivarPaciente =
  | { ok: true }
  | { ok: false; paso: 'paciente' | 'series' | 'turnos'; error: string }

// Desactivar un paciente: pacientes.activo=false, da de baja sus series de
// turnos fijos activas y borra los turnos futuros pendientes/confirmados de
// esas series — mismo efecto que ya hacía el guardado de "Editar paciente"
// al pasar el switch a Inactivo (ver PacienteDetalle.tsx), ahora compartido
// también con la acción "Marcar como inactivo" del menú, y con manejo de
// error real: antes, un fallo en cualquiera de estos pasos se ignoraba en
// silencio y la UI mostraba éxito igual.
//
// Reintentable sin duplicar efectos: cada paso es idempotente ante un
// reintento parcial — poner pacientes.activo en false de nuevo no cambia
// nada si ya estaba; el UPDATE de turnos_recurrentes solo toca las que
// siguen con activo=true; el DELETE de turnos solo borra lo que sigue
// matcheando el filtro (lo ya borrado no vuelve a aparecer ni se reintenta).
// Por eso nunca hay que gatear la llamada completa en "¿ya estaba inactivo?"
// — si un intento anterior puso pacientes.activo=false pero falló después
// en series o turnos, un reintento tiene que poder terminar ese trabajo.
//
// Colaboradoras: `pacientes` no tiene policy de RLS para colaboradoras (solo
// auth.uid()=terapeuta_id) — por eso el paso 1 pasa por la RPC
// actualizar_paciente_colaborador (acepta un payload parcial) cuando
// esColaborador. `turnos_recurrentes` tampoco tiene policy de colaboradora
// ni una RPC equivalente: si una colaboradora da de baja un paciente con
// series activas, el paso 2 va a fallar con un error de permisos real — no
// es un bug nuevo de esta función, es el mismo límite que ya existía (antes
// se ignoraba en silencio).
export async function desactivarPaciente(
  supabase: SupabaseClient<Database>,
  pacienteId: string,
  esColaborador: boolean,
): Promise<ResultadoDesactivarPaciente> {
  // 1) pacientes.activo = false
  if (esColaborador) {
    const { error } = await supabase.rpc('actualizar_paciente_colaborador', {
      p_paciente_id: pacienteId,
      p_datos: { activo: false },
    })
    if (error) return { ok: false, paso: 'paciente', error: error.message }
  } else {
    const { error } = await supabase.from('pacientes').update({ activo: false }).eq('id', pacienteId)
    if (error) return { ok: false, paso: 'paciente', error: error.message }
  }

  // 2) turnos_recurrentes.activo = false para las series activas del paciente
  const { error: errorSeries } = await supabase
    .from('turnos_recurrentes')
    .update({ activo: false })
    .eq('paciente_id', pacienteId)
    .eq('activo', true)
  if (errorSeries) return { ok: false, paso: 'series', error: errorSeries.message }

  // 3) Borrar turnos futuros pendientes/confirmados de esas series. Los
  // google_event_id salen del propio DELETE (select tras el delete), no de
  // una consulta previa — así coinciden exactamente con lo que se borró de
  // verdad, sin ventana de carrera entre "leer" y "borrar".
  const { data: turnosBorrados, error: errorTurnos } = await supabase
    .from('turnos')
    .delete()
    .eq('paciente_id', pacienteId)
    .not('serie_recurrente_id', 'is', null)
    .in('estado', ['pendiente', 'confirmado'])
    .gte('fecha_hora', new Date().toISOString())
    .select('google_event_id')
  if (errorTurnos) return { ok: false, paso: 'turnos', error: errorTurnos.message }

  // Limpieza de Google Calendar — solo si el borrado salió bien, y nunca
  // bloqueante: si Calendar falla, la desactivación ya es exitosa igual (los
  // datos ya quedaron correctos en la base, que es lo que importa).
  const googleEventIds = (turnosBorrados ?? [])
    .map((t) => t.google_event_id)
    .filter((id): id is string => !!id)

  if (googleEventIds.length > 0) {
    fetch('/api/google-calendar/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ google_event_ids: googleEventIds, action: 'delete' }),
    }).catch(() => {})
  }

  return { ok: true }
}
