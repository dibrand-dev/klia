import { NextResponse, type NextRequest } from 'next/server'
import crypto from 'node:crypto'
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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken : null
    if (!refreshToken) {
      return osdeError(req, 401, 'Refresh token inválido o vencido')
    }

    const supabase = serviceClient()
    const { data: fila } = await supabase
      .from('osde_refresh_tokens')
      .select('usuario, expires_at, revoked_at')
      .eq('token_hash', sha256Hex(refreshToken))
      .maybeSingle()

    const vencido = !fila || !!fila.revoked_at || new Date(fila.expires_at).getTime() <= Date.now()
    if (vencido || !fila) {
      return osdeError(req, 401, 'Refresh token inválido o vencido')
    }

    const { accessTtlSeg } = await getOsdeConfig()
    const accessToken = signAccessToken({ sub: fila.usuario, roles: ROLES, ttlSeg: accessTtlSeg })

    // Sin rotación: se devuelve el MISMO refreshToken recibido, para no
    // romper refrescos concurrentes de OSDE.
    return NextResponse.json({
      id: crypto.randomUUID(),
      user: fila.usuario,
      roles: ROLES,
      accessToken,
      tokenType: 'Bearer',
      refreshToken,
      expires: String(accessTtlSeg - 1),
    })
  } catch {
    console.error('[osde/auth/refreshToken] error inesperado')
    return osdeError(req, 500, 'Error interno')
  }
}
