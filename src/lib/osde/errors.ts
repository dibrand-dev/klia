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

// Errores FHIR — distintos de osdeError (que es la forma propia del resto
// de la API OSDE): 400/404/422 de un endpoint FHIR se devuelven como
// OperationOutcome, nunca con la forma timestamp/error/path de arriba.
export function operationOutcome(status: 400 | 404 | 422, code: 'invalid' | 'not-found' | 'structure', text: string) {
  return NextResponse.json(
    {
      resourceType: 'OperationOutcome',
      id: String(status),
      issue: [
        {
          severity: 'error',
          code,
          details: { text },
        },
      ],
    },
    { status }
  )
}
