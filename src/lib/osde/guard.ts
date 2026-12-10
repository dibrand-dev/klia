import type { NextRequest } from 'next/server'
import { verifyAccessToken, type ClaimsAccessToken } from './jwt'
import { osdeError } from './errors'

export type ResultadoGuard =
  | { ok: true; claims: ClaimsAccessToken }
  | { ok: false; response: ReturnType<typeof osdeError> }

// Para los endpoints de negocio que vengan después de auth/healthcheck —
// ninguno de los tres de este cambio lo necesita (signin/refreshToken emiten
// el token, healthcheck no requiere auth).
export function requireOsdeAuth(req: NextRequest): ResultadoGuard {
  const auth = req.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/.exec(auth)
  if (!match) {
    return { ok: false, response: osdeError(req, 401, 'Token no provisto') }
  }

  const resultado = verifyAccessToken(match[1])
  if (!resultado.ok) {
    return { ok: false, response: osdeError(req, 401, 'Token inválido o vencido') }
  }

  return { ok: true, claims: resultado.claims }
}
