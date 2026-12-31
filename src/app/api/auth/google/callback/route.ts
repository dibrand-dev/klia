import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { oauth2Client } from '@/lib/google-calendar'
import type { Database } from '@/types/database'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { ESTADO_GOOGLE, borrarEstado, estadoValido } from '@/lib/oauth-state'

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.klia.com.ar'

function serviceClient() {
  return createServiceClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export async function GET(req: NextRequest) {
  const code = new URL(req.url).searchParams.get('code')

  // Antes de canjear el code: hay sesión y la conexión la inició este navegador.
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  const { data: { user } } = await supabase.auth.getUser()
  const stateValido = estadoValido(req, ESTADO_GOOGLE)

  if (!code || !efectivo || !user || !stateValido) {
    console.warn('[google/callback] conexión rechazada', { conSesion: !!efectivo, stateValido })
    return NextResponse.redirect(`${appUrl}/ajustes/integraciones?google=error`)
  }
  // Cada cuenta conecta Google solo sobre sí misma: una asistente nunca escribe
  // sobre la de su profesional.
  const terapeutaId = user.id

  try {
    const { tokens } = await oauth2Client.getToken(code)

    if (!tokens.access_token || !tokens.refresh_token) {
      return NextResponse.redirect(`${appUrl}/ajustes/integraciones?google=error`)
    }

    const db = serviceClient()
    const { error: upsertError } = await db.from('google_calendar_tokens').upsert(
      {
        terapeuta_id: terapeutaId,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        token_expiry: new Date(tokens.expiry_date ?? Date.now() + 3600000).toISOString(),
        sync_enabled: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'terapeuta_id' },
    )

    if (upsertError) {
      console.error('🔴 GCAL TOKEN UPSERT FAILED:', upsertError.message)
      return NextResponse.redirect(`${appUrl}/ajustes/integraciones?google=error`)
    }

    const res = NextResponse.redirect(`${appUrl}/ajustes/integraciones?google=connected&t=${Date.now()}`)
    borrarEstado(res, ESTADO_GOOGLE)
    return res
  } catch {
    return NextResponse.redirect(`${appUrl}/ajustes/integraciones?google=error`)
  }
}
