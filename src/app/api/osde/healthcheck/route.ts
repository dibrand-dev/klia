import { NextResponse } from 'next/server'
import { osdeError } from '@/lib/osde/errors'
import type { NextRequest } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Sin autenticación — es el único endpoint OSDE pensado para probarse sin
// credenciales.
export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ status: 'OK, la API se encuentra online.' })
  } catch {
    return osdeError(req, 500, 'Error interno')
  }
}
