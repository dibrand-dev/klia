import { NextRequest, NextResponse } from 'next/server'
import { verificarCron } from '@/lib/cron-auth'
import { serviceClient } from '@/lib/supabase/service'
import { procesarNoshowDeHoy } from '@/lib/osde/noshow'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Corre una vez por día, programado en vercel.json a la hora UTC que
// corresponde a configuracion.osde_noshow_hora_art (22 ART = 01:00 UTC,
// ART es UTC-3 fijo todo el año). Si esa clave de config cambia, hay que
// actualizar vercel.json a mano y redeployar — el cron de Vercel es
// estático, no lee la config en cada corrida para decidir CUÁNDO disparar;
// la lógica de abajo (procesarNoshowDeHoy) solo decide QUÉ día de ART
// corresponde usando la hora real al momento de ejecutarse.
export async function GET(req: NextRequest) {
  if (!verificarCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const resultado = await procesarNoshowDeHoy(serviceClient(), new Date())
    return NextResponse.json(resultado)
  } catch {
    console.error('[cron/osde-noshow] error inesperado')
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
