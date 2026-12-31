import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { COOKIE_ESTADO_MP, guardarCredencialesMp } from '@/lib/mp-credenciales'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.klia.com.ar'

function serviceClient() {
  return createServiceClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get('code')
  const state = searchParams.get('state')

  // Solo se conecta la cuenta de la sesión actual, y solo si la conexión la inició
  // este mismo navegador (el state es aleatorio y quedó en una cookie). El id del
  // profesional nunca sale de la URL.
  const efectivo = await getEffectiveTerapeutaIdServer(createClient())
  const stateValido = !!state && state === req.cookies.get(COOKIE_ESTADO_MP)?.value

  if (!code || !stateValido || !efectivo || efectivo.esColaborador) {
    console.warn('[mercadopago/callback] conexión rechazada', {
      conSesion: !!efectivo, esAsistente: !!efectivo?.esColaborador, stateValido,
    })
    return NextResponse.redirect(`${appUrl}/ajustes?mp=error`)
  }
  const terapeutaId = efectivo.terapeutaId

  try {
    // Exchange code for tokens
    const tokenRes = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: process.env.MP_CLIENT_ID,
        client_secret: process.env.MP_CLIENT_SECRET,
        code,
        redirect_uri: `${appUrl}/api/auth/mercadopago/callback`,
        grant_type: 'authorization_code',
      }),
    })

    if (!tokenRes.ok) {
      console.error('MP token exchange failed:', await tokenRes.text())
      return NextResponse.redirect(`${appUrl}/ajustes?mp=error`)
    }

    const tokenData = await tokenRes.json() as {
      access_token: string
      refresh_token: string
      user_id: number
      expires_in: number
      public_key: string
    }

    // Get MP user info
    const userRes = await fetch(`https://api.mercadopago.com/users/${tokenData.user_id}`, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    })

    const mpUser = userRes.ok ? await userRes.json() as { email: string; first_name: string; last_name: string } : null

    const expiry = new Date(Date.now() + tokenData.expires_in * 1000).toISOString()

    const db = serviceClient()
    // Primero las credenciales: si fallan, la cuenta no queda como conectada.
    await guardarCredencialesMp(terapeutaId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? null,
      tokenExpiry: expiry,
    })
    const { error: perfilError } = await db.from('profiles').update({
      mp_user_id: String(tokenData.user_id),
      mp_public_key: tokenData.public_key ?? null,
      mp_email: mpUser?.email ?? null,
      mp_nombre: mpUser ? `${mpUser.first_name} ${mpUser.last_name}`.trim() : null,
    } as never).eq('id', terapeutaId)
    if (perfilError) throw new Error(`No se pudo actualizar el perfil: ${perfilError.message}`)

    const res = NextResponse.redirect(`${appUrl}/ajustes?mp=connected&t=${Date.now()}`)
    res.cookies.set(COOKIE_ESTADO_MP, '', { path: '/api/auth/mercadopago', maxAge: 0 })
    return res
  } catch (err) {
    console.error('MP OAuth callback error:', err)
    return NextResponse.redirect(`${appUrl}/ajustes?mp=error`)
  }
}
