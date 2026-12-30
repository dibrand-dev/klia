import { NextRequest, NextResponse } from 'next/server'
import { verificarCron } from '@/lib/cron-auth'
import { serviceClient } from '@/lib/supabase/service'
import { conciliarPagosRecientes } from '@/lib/suscripcion/conciliacion'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Cada 10 minutos: registra el primer cobro de una suscripción nueva cuando el
// webhook no pudo. No evalúa mora ni corta accesos (eso es del cron diario).
export async function GET(req: NextRequest) {
  if (!verificarCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    return NextResponse.json(await conciliarPagosRecientes(serviceClient()))
  } catch (err) {
    console.error('[cron/conciliar-pagos-recientes] no se pudieron leer las suscripciones', err)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
