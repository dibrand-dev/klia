import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { COOKIE_ESTADO_MP } from '@/lib/mp-credenciales'

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.klia.com.ar'

export async function GET() {
  const efectivo = await getEffectiveTerapeutaIdServer(createClient())
  if (!efectivo) return NextResponse.redirect(`${appUrl}/login`)
  // La cuenta de Mercado Pago es del profesional: una asistente no la conecta.
  if (efectivo.esColaborador) return NextResponse.redirect(`${appUrl}/ajustes?mp=error`)

  const state = crypto.randomUUID()
  const params = new URLSearchParams({
    client_id: process.env.MP_CLIENT_ID!,
    response_type: 'code',
    platform_id: 'mp',
    redirect_uri: `${appUrl}/api/auth/mercadopago/callback`,
    state,
  })

  const res = NextResponse.redirect(
    `https://auth.mercadopago.com.ar/authorization?${params.toString()}`
  )
  res.cookies.set(COOKIE_ESTADO_MP, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/mercadopago',
    maxAge: 30 * 60,
  })
  return res
}
