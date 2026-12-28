import { NextRequest, NextResponse } from 'next/server'
import { verificarCron } from '@/lib/cron-auth'
import { processOutbox } from '@/lib/osde/outbox'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!verificarCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const resultado = await processOutbox()
    return NextResponse.json(resultado)
  } catch {
    console.error('[cron/osde-outbox] error inesperado')
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
