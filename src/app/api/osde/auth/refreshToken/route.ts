import { NextResponse, type NextRequest } from 'next/server'
import crypto from 'node:crypto'
import { osdeError } from '@/lib/osde/errors'
import { getOsdeConfig } from '@/lib/osde/config'
import { signAccessToken } from '@/lib/osde/jwt'
import { serviceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ROLES = ['ROLE_OSDE']
const MENSAJE_TOKEN_VENCIDO = 'Error: token vencido'

function sha256Hex(valor: string): string {
  return crypto.createHash('sha256').update(valor, 'utf8').digest('hex')
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken : null
    if (!refreshToken) {
      return osdeError(req, 401, MENSAJE_TOKEN_VENCIDO)
    }

    const supabase = serviceClient()
    const ahora = new Date().toISOString()

    // Reclamo atómico — un único UPDATE ... WHERE ... RETURNING (vía
    // .update().select()): revoked_at dobla como marca de "ya usado por
    // rotación". Si el token ya fue usado, revocado a mano, venció, o nunca
    // existió, no matchea ninguna fila. Dos requests concurrentes con el
    // mismo refreshToken nunca pueden tener éxito los dos — el que pierde
    // la carrera encuentra revoked_at ya seteado por el que ganó.
    const { data: filaReclamada, error: errorReclamo } = await supabase
      .from('osde_refresh_tokens')
      .update({ revoked_at: ahora })
      .eq('token_hash', sha256Hex(refreshToken))
      .is('revoked_at', null)
      .gt('expires_at', ahora)
      .select('usuario')
      .maybeSingle()

    if (errorReclamo || !filaReclamada) {
      return osdeError(req, 401, MENSAJE_TOKEN_VENCIDO)
    }

    const { accessTtlSeg, refreshTtlSeg } = await getOsdeConfig()
    const accessToken = signAccessToken({ sub: filaReclamada.usuario, roles: ROLES, ttlSeg: accessTtlSeg })

    // Rotación: nunca se devuelve el refreshToken recibido (ya quedó
    // revocado arriba) — siempre se emite uno nuevo.
    const nuevoRefreshToken = crypto.randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + refreshTtlSeg * 1000).toISOString()

    const { error: insertError } = await supabase
      .from('osde_refresh_tokens')
      .insert({ token_hash: sha256Hex(nuevoRefreshToken), usuario: filaReclamada.usuario, expires_at: expiresAt })

    if (insertError) {
      // El token viejo ya quedó revocado — si esto falla, OSDE se queda sin
      // refresh válido y va a tener que volver a hacer signin. Preferible a
      // devolver una respuesta con datos inconsistentes.
      console.error('[osde/auth/refreshToken] error insertando el nuevo refresh token')
      return osdeError(req, 500, 'Error interno')
    }

    return NextResponse.json({
      id: crypto.randomUUID(),
      user: filaReclamada.usuario,
      roles: ROLES,
      accessToken,
      tokenType: 'Bearer',
      refreshToken: nuevoRefreshToken,
      expires: String(accessTtlSeg - 1),
    })
  } catch {
    console.error('[osde/auth/refreshToken] error inesperado')
    return osdeError(req, 500, 'Error interno')
  }
}
