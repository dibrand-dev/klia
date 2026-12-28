import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { esOverlapTurno, mensajeErrorTurno } from '@/lib/errores-turno'
import { onTurnoPresencia } from '@/lib/osde/hooks'

export const runtime = 'nodejs'

const ESTADOS_VALIDOS = ['en_espera', 'en_consultorio', 'atendido', 'ausente', 'en_preparacion']

export async function PATCH(req: NextRequest) {
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const { turno_id, estado_atencion } = await req.json() as { turno_id: string; estado_atencion: string }

  if (!turno_id || !estado_atencion) {
    return NextResponse.json({ error: 'Faltan parámetros' }, { status: 400 })
  }

  if (!ESTADOS_VALIDOS.includes(estado_atencion)) {
    return NextResponse.json({ error: 'Estado inválido' }, { status: 400 })
  }

  const { data: turno, error: fetchError } = await supabase
    .from('turnos')
    .select('id, terapeuta_id, estado, llegada_at, inicio_real_at, fin_real_at')
    .eq('id', turno_id)
    .single()

  if (fetchError || !turno) {
    return NextResponse.json({ error: 'Turno no encontrado' }, { status: 404 })
  }

  if (turno.terapeuta_id !== efectivo.terapeutaId) {
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403 })
  }

  // Sincroniza con el campo de negocio `estado` — nunca pisa un turno ya cancelado.
  const ahora = new Date().toISOString()
  const update: {
    estado_atencion: string
    estado?: string
    llegada_at?: string
    inicio_real_at?: string
    fin_real_at?: string
  } = { estado_atencion }
  if (turno.estado !== 'cancelado') {
    if (estado_atencion === 'atendido') update.estado = 'realizado'
    if (estado_atencion === 'ausente') update.estado = 'no_asistio'
  }
  // Timestamps reales de atención — nunca pisa un valor ya cargado.
  if (estado_atencion === 'en_espera' && !turno.llegada_at) update.llegada_at = ahora
  if (estado_atencion === 'en_consultorio' && !turno.inicio_real_at) update.inicio_real_at = ahora
  if (estado_atencion === 'atendido') {
    if (!turno.fin_real_at) update.fin_real_at = ahora
    if (!turno.inicio_real_at) update.inicio_real_at = ahora
  }

  const { data: updated, error: updateError } = await supabase
    .from('turnos')
    .update(update)
    .eq('id', turno_id)
    .select()
    .single()

  if (updateError) {
    console.error('[api/turnos/estado-atencion] Error al actualizar turno', turno_id, updateError.message)
    const overlap = esOverlapTurno(updateError.message)
    return NextResponse.json(
      { error: mensajeErrorTurno(updateError.message), code: overlap ? 'TURNO_OVERLAP' : 'TURNO_UPDATE_ERROR' },
      { status: overlap ? 409 : 500 },
    )
  }

  // Cola Klia→OSDE: "En consultorio"/"Atendido" → presentismo 'arrived' si
  // el turno vino de OSDE (hooks nunca lanza, no bloquea la respuesta).
  await onTurnoPresencia(turno_id, estado_atencion)

  return NextResponse.json({ ok: true, turno: updated })
}
