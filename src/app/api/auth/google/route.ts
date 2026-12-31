import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAuthUrl } from '@/lib/google-calendar'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { ESTADO_GOOGLE, guardarEstado } from '@/lib/oauth-state'

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.klia.com.ar'

export async function GET() {
  const efectivo = await getEffectiveTerapeutaIdServer(createClient())
  if (!efectivo) return NextResponse.redirect(`${appUrl}/login`)

  const state = crypto.randomUUID()
  const res = NextResponse.redirect(getAuthUrl(state))
  guardarEstado(res, ESTADO_GOOGLE, state)
  return res
}
