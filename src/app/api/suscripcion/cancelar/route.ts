import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { preApproval } from '@/lib/mercadopago'
import { serviceClient } from '@/lib/supabase/service'
import { consultarFechaMP } from '@/lib/suscripcion/pagos'
import { aplicarCancelacion, prepararCancelacion, type PlanCancelacion } from '@/lib/suscripcion/cancelacion'

export async function PATCH() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const { data: sub, error: subError } = await supabase
    .from('suscripciones')
    .select('id, mp_preapproval_id')
    .eq('terapeuta_id', user.id)
    .eq('estado', 'authorized')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (subError || !sub) {
    return NextResponse.json({ error: 'No se encontró suscripción activa' }, { status: 404 })
  }

  if (!sub.mp_preapproval_id) {
    return NextResponse.json(
      { error: 'Esta suscripción no tiene una suscripción de Mercado Pago asociada. Contactá a soporte.' },
      { status: 422 },
    )
  }

  const db = serviceClient()

  // Antes de cancelar en MP: si falta la fecha de vencimiento hay que pedírsela.
  let plan: PlanCancelacion | null = null
  try {
    plan = await prepararCancelacion(db, sub.id, consultarFechaMP)
  } catch (err) {
    console.error('[cancelar] no se pudo preparar la cancelación', sub.id, err)
  }
  if (!plan) {
    return NextResponse.json({ error: 'No pudimos cancelar tu suscripción. Intentá de nuevo.' }, { status: 500 })
  }

  try {
    await preApproval.update({
      id: sub.mp_preapproval_id,
      body: { status: 'cancelled' },
    })
  } catch (err) {
    console.error('[cancelar] preApproval.update falló:', err)
    return NextResponse.json(
      { error: 'No pudimos cancelar tu suscripción en Mercado Pago. Intentá de nuevo o contactá a soporte.' },
      { status: 502 },
    )
  }

  try {
    const { accesoHasta } = await aplicarCancelacion(db, plan)
    return NextResponse.json({ ok: true, acceso_hasta: accesoHasta })
  } catch (err) {
    console.error('[cancelar] cancelada en MP pero no se pudo actualizar la cuenta', sub.id, err)
    return NextResponse.json(
      { error: 'Tu suscripción se canceló en Mercado Pago, pero no pudimos actualizar tu cuenta. Escribinos a hola@klia.com.ar.' },
      { status: 500 },
    )
  }
}
