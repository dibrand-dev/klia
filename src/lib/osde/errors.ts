import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const TEXTO_HTTP = {
  401: 'Unauthorized',
  403: 'Forbidden',
  500: 'Internal Server Error',
} as const

type StatusOsde = keyof typeof TEXTO_HTTP

export function osdeError(req: NextRequest, status: StatusOsde, message: string) {
  return NextResponse.json(
    {
      timestamp: new Date().toISOString(),
      status,
      error: TEXTO_HTTP[status],
      message,
      path: new URL(req.url).pathname,
    },
    { status }
  )
}
