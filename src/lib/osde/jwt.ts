import crypto from 'node:crypto'

const ISS = 'klia-osde'

export type ClaimsAccessToken = {
  iss: typeof ISS
  sub: string
  roles: string[]
  iat: number
  exp: number
  jti: string
}

// Nunca un secreto por defecto: sin OSDE_JWT_SECRET configurado (o demasiado
// corto), firmar/verificar debe fallar fuerte — el endpoint lo atrapa en su
// try/catch y responde 500.
function getSecret(): Buffer {
  const secret = process.env.OSDE_JWT_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('OSDE_JWT_SECRET no configurado o con menos de 32 caracteres')
  }
  return Buffer.from(secret, 'utf8')
}

function base64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64urlDecode(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}

function firmar(datos: string, secret: Buffer): string {
  return base64url(crypto.createHmac('sha256', secret).update(datos).digest())
}

export function signAccessToken({ sub, roles, ttlSeg }: { sub: string; roles: string[]; ttlSeg: number }): string {
  const secret = getSecret()
  const ahora = Math.floor(Date.now() / 1000)
  const header = { alg: 'HS256', typ: 'JWT' }
  const payload: ClaimsAccessToken = {
    iss: ISS,
    sub,
    roles,
    iat: ahora,
    exp: ahora + ttlSeg,
    jti: crypto.randomUUID(),
  }

  const headerB64 = base64url(JSON.stringify(header))
  const payloadB64 = base64url(JSON.stringify(payload))
  const firma = firmar(`${headerB64}.${payloadB64}`, secret)
  return `${headerB64}.${payloadB64}.${firma}`
}

export type ResultadoVerificacion = { ok: true; claims: ClaimsAccessToken } | { ok: false }

export function verifyAccessToken(token: string): ResultadoVerificacion {
  const secret = getSecret()

  const partes = token.split('.')
  if (partes.length !== 3) return { ok: false }
  const [headerB64, payloadB64, firmaRecibida] = partes

  let header: { alg?: string }
  let claims: ClaimsAccessToken
  try {
    header = JSON.parse(base64urlDecode(headerB64).toString('utf8'))
    claims = JSON.parse(base64urlDecode(payloadB64).toString('utf8'))
  } catch {
    return { ok: false }
  }

  if (header.alg !== 'HS256') return { ok: false }

  // La firma siempre se calcula con HMAC-SHA256 propio (nunca según lo que
  // diga el header) — el chequeo de arriba es solo validación de entrada,
  // no una decisión de qué algoritmo usar para verificar.
  const firmaEsperada = firmar(`${headerB64}.${payloadB64}`, secret)
  const bufRecibida = Buffer.from(firmaRecibida)
  const bufEsperada = Buffer.from(firmaEsperada)
  if (bufRecibida.length !== bufEsperada.length) return { ok: false }
  if (!crypto.timingSafeEqual(bufRecibida, bufEsperada)) return { ok: false }

  if (claims.iss !== ISS) return { ok: false }

  const ahora = Math.floor(Date.now() / 1000)
  if (typeof claims.exp !== 'number' || claims.exp <= ahora) return { ok: false }

  return { ok: true, claims }
}
