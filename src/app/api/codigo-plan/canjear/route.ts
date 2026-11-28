import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const body = await req.json()
  const { codigo } = body as { codigo?: string }
  if (!codigo || typeof codigo !== 'string' || !codigo.trim()) {
    return NextResponse.json({ error: 'El código es obligatorio' }, { status: 400 })
  }

  const { data, error } = await supabase.rpc('canjear_codigo_plan', {
    p_codigo: codigo.trim(),
  })

  if (error) {
    console.error('[codigo-plan] Error al canjear código:', error)
    return NextResponse.json({ error: 'Error al validar el código' }, { status: 500 })
  }

  const result = data as
    | { success: true; plan: string; limite_pacientes: number | null }
    | { success: false; error: string; activos?: number; limite?: number }

  if (!result.success) {
    const mensajes: Record<string, string> = {
      no_autorizado: 'No pudimos validar tu cuenta para canjear este código.',
      codigo_invalido: 'El código ingresado no es válido.',
      codigo_vencido: 'Este código ya venció.',
      usos_agotados: 'Este código ya alcanzó su límite de usos.',
      ya_canjeo: 'Tu cuenta ya canjeó un código de plan.',
      cuenta_con_pagos: 'Tu cuenta ya tiene pagos registrados, no se puede pasar a un plan gratuito.',
      excede_limite_pacientes: `Tenés ${result.activos ?? 0} pacientes activos y el plan Gratis permite hasta ${result.limite ?? 20}. Archivá pacientes para poder canjear el código.`,
    }
    return NextResponse.json(
      // codigo_error: código de error crudo de la RPC — lo usan los 3
      // callers (Onboarding/SuscripcionPortal/PlanesSection) para decidir si
      // conviene reintentar contra /api/codigo-descuento/aplicar (solo
      // cuando es 'codigo_invalido': puede ser un código de descuento, no de
      // plan) sin depender de parsear el mensaje en español.
      { error: mensajes[result.error] ?? 'No se pudo canjear el código.', codigo_error: result.error },
      { status: 400 },
    )
  }

  return NextResponse.json({ ok: true, plan: result.plan, limite_pacientes: result.limite_pacientes })
}
