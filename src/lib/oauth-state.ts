import type { NextRequest, NextResponse } from 'next/server'

// State de OAuth: un valor aleatorio que queda en una cookie httpOnly del
// navegador que inicia la conexión. El callback solo sigue si la URL trae ese
// mismo valor. De quién es la cuenta lo dice la sesión, nunca el state.

interface Estado {
  cookie: string
  path: string
}

export const ESTADO_MP: Estado = { cookie: 'mp_oauth_state', path: '/api/auth/mercadopago' }
export const ESTADO_GOOGLE: Estado = { cookie: 'google_oauth_state', path: '/api/auth/google' }

export function guardarEstado(res: NextResponse, { cookie, path }: Estado, state: string) {
  res.cookies.set(cookie, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path,
    maxAge: 30 * 60,
  })
}

export function estadoValido(req: NextRequest, { cookie }: Estado): boolean {
  const state = new URL(req.url).searchParams.get('state')
  return !!state && state === req.cookies.get(cookie)?.value
}

export function borrarEstado(res: NextResponse, { cookie, path }: Estado) {
  res.cookies.set(cookie, '', { path, maxAge: 0 })
}
