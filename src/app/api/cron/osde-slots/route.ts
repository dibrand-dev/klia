import { NextRequest, NextResponse } from 'next/server'
import { verificarCron } from '@/lib/cron-auth'
import { serviceClient } from '@/lib/supabase/service'
import { generarSlotsProfesional } from '@/lib/osde/slots-generator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_PROFESIONALES = 20
const PRESUPUESTO_MS = 50_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  if (!verificarCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const profesionalIdParam = req.nextUrl.searchParams.get('profesional_id')

  let procesados = 0
  let insertados = 0
  let retirados = 0
  let reactivados = 0
  let errores = 0

  // Un solo profesional (nunca se loguea su id en los errores de abajo).
  if (profesionalIdParam) {
    if (!UUID_RE.test(profesionalIdParam)) {
      return NextResponse.json({ error: 'profesional_id inválido' }, { status: 400 })
    }
    try {
      const r = await generarSlotsProfesional(profesionalIdParam)
      procesados = 1
      insertados = r.insertados
      retirados = r.retirados
      reactivados = r.reactivados
    } catch {
      errores = 1
      console.error('[cron/osde-slots] error generando slots para un profesional')
    }
    return NextResponse.json({ procesados, insertados, retirados, reactivados, errores })
  }

  // Lote: hasta MAX_PROFESIONALES habilitados, los más atrasados primero.
  const db = serviceClient()
  const { data: candidatos } = await db
    .from('osde_profesionales')
    .select('profesional_id')
    .eq('habilitado', true)
    .order('slots_generados_at', { ascending: true, nullsFirst: true })
    .limit(MAX_PROFESIONALES)

  const inicio = Date.now()
  for (const candidato of candidatos ?? []) {
    if (Date.now() - inicio > PRESUPUESTO_MS) break
    try {
      const r = await generarSlotsProfesional(candidato.profesional_id)
      procesados++
      insertados += r.insertados
      retirados += r.retirados
      reactivados += r.reactivados
    } catch {
      errores++
      console.error('[cron/osde-slots] error generando slots para un profesional')
    }
  }

  return NextResponse.json({ procesados, insertados, retirados, reactivados, errores })
}
