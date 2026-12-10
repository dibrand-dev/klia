import { NextResponse, type NextRequest } from 'next/server'
import crypto from 'node:crypto'
import { waitUntil } from '@vercel/functions'
import { osdeError } from '@/lib/osde/errors'
import { getOsdeConfig } from '@/lib/osde/config'
import { signAccessToken } from '@/lib/osde/jwt'
import { serviceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ROLES = ['ROLE_OSDE']

function sha256Hex(valor: string): string {
  return crypto.createHash('sha256').update(valor, 'utf8').digest('hex')
}

// Compara sha256 de ambos lados (timingSafeEqual exige buffers de igual
// longitud — comparar hashes de largo fijo evita filtrar la longitud real
// de la credencial esperada).
function compararSeguro(recibido: string, esperado: string): boolean {
  const a = Buffer.from(sha256Hex(recibido))
  const b = Buffer.from(sha256Hex(esperado))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// Oportunista, nunca bloquea la respuesta ni la hace fallar: borra filas ya
// vencidas hace más de 1 día, máx. 100 por request.
async function limpiarTokensVencidos(supabase: ReturnType<typeof serviceClient>): Promise<void> {
  try {
    const haceUnDia = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data } = await supabase
      .from('osde_refresh_tokens')
      .select('id')
      .lt('expires_at', haceUnDia)
      .limit(100)

    const ids = (data ?? []).map((fila) => fila.id)
    if (ids.length > 0) {
      await supabase.from('osde_refresh_tokens').delete().in('id', ids)
    }
  } catch {
    console.error('[osde/auth/signin] error en limpieza oportunista de tokens vencidos')
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const user = typeof body?.user === 'string' ? body.user : null
    const password = typeof body?.password === 'string' ? body.password : null

    const envUser = process.env.OSDE_PROVIDER_USER
    const envPassword = process.env.OSDE_PROVIDER_PASSWORD
    if (!envUser || !envPassword) {
      console.error('[osde/auth/signin] faltan OSDE_PROVIDER_USER/OSDE_PROVIDER_PASSWORD')
      return osdeError(req, 500, 'Error interno')
    }

    if (!user || !password || !compararSeguro(user, envUser) || !compararSeguro(password, envPassword)) {
      return osdeError(req, 401, 'Credenciales inválidas')
    }

    const { accessTtlSeg, refreshTtlSeg } = await getOsdeConfig()
    const accessToken = signAccessToken({ sub: user, roles: ROLES, ttlSeg: accessTtlSeg })
    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + refreshTtlSeg * 1000).toISOString()

    const supabase = serviceClient()
    const { error: insertError } = await supabase
      .from('osde_refresh_tokens')
      .insert({ token_hash: sha256Hex(refreshToken), usuario: user, expires_at: expiresAt })

    if (insertError) {
      console.error('[osde/auth/signin] error insertando refresh token')
      return osdeError(req, 500, 'Error interno')
    }

    // Un nuevo signin NO invalida tokens previos — solo se agrega esta fila.
    waitUntil(limpiarTokensVencidos(supabase))

    return NextResponse.json({
      id: crypto.randomUUID(),
      user,
      roles: ROLES,
      accessToken,
      tokenType: 'Bearer',
      refreshToken,
      expires: String(accessTtlSeg - 1),
    })
  } catch {
    console.error('[osde/auth/signin] error inesperado')
    return osdeError(req, 500, 'Error interno')
  }
}
