import { NextRequest, NextResponse } from 'next/server'
import { verificarCron } from '@/lib/cron-auth'
import { serviceClient } from '@/lib/supabase/service'
import { generarSlotsProfesional, type DetalleSede } from '@/lib/osde/slots-generator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// `dynamic` solo afecta el render de la ruta, no las fetch() individuales
// que hace supabase-js por debajo — esas ya van con cache:'no-store'
// explícito en el cliente (ver src/lib/supabase/service.ts y el
// serviceClient propio de booking/slots.ts). Esto es una capa extra de
// defensa a nivel de route segment, no el fix real de la caché.
export const fetchCache = 'force-no-store'

const MAX_PROFESIONALES = 20
const PRESUPUESTO_MS = 50_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type SedeSinDatosPersonales = { sucursal_id: string; modalidad: 'AMB' | 'VR'; calculados: number }
type SedeDetalle = SedeSinDatosPersonales & { retirarian: number; reactivarian: number }

function acumularSede(
  detalleGenerador: DetalleSede[],
  calculadosPorSede: SedeSinDatosPersonales[],
  detalle: SedeDetalle[],
  dryRun: boolean,
) {
  for (const s of detalleGenerador) {
    calculadosPorSede.push({ sucursal_id: s.sucursalId, modalidad: s.modalidad, calculados: s.calculados })
    if (dryRun) {
      detalle.push({
        sucursal_id: s.sucursalId,
        modalidad: s.modalidad,
        calculados: s.calculados,
        retirarian: s.retirarian,
        reactivarian: s.reactivarian,
      })
    }
  }
}

export async function GET(req: NextRequest) {
  if (!verificarCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const profesionalIdParam = req.nextUrl.searchParams.get('profesional_id')
  const dryRun = req.nextUrl.searchParams.get('dry_run') === '1'

  let procesados = 0
  let insertados = 0
  let retirados = 0
  let reactivados = 0
  let errores = 0
  const motivos: string[] = []
  const calculadosPorSede: SedeSinDatosPersonales[] = []
  const detalle: SedeDetalle[] = []

  // Un solo profesional (nunca se loguea su id en los errores de abajo).
  if (profesionalIdParam) {
    if (!UUID_RE.test(profesionalIdParam)) {
      return NextResponse.json({ error: 'profesional_id inválido' }, { status: 400 })
    }
    try {
      const r = await generarSlotsProfesional(profesionalIdParam, { dryRun })
      procesados = 1
      insertados = r.insertados
      retirados = r.retirados
      reactivados = r.reactivados
      if (r.omitido) {
        motivos.push(r.omitido)
        errores = 1
      }
      acumularSede(r.calculadosPorSede, calculadosPorSede, detalle, dryRun)
    } catch {
      errores = 1
      console.error('[cron/osde-slots] error generando slots para un profesional')
    }
    return NextResponse.json({
      procesados, insertados, retirados, reactivados, errores, motivos,
      calculados_por_sede: calculadosPorSede,
      ...(dryRun ? { dry_run: true, detalle } : {}),
    })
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
      const r = await generarSlotsProfesional(candidato.profesional_id, { dryRun })
      procesados++
      insertados += r.insertados
      retirados += r.retirados
      reactivados += r.reactivados
      if (r.omitido) {
        motivos.push(r.omitido)
        errores++
      }
      acumularSede(r.calculadosPorSede, calculadosPorSede, detalle, dryRun)
    } catch {
      errores++
      console.error('[cron/osde-slots] error generando slots para un profesional')
    }
  }

  return NextResponse.json({
    procesados, insertados, retirados, reactivados, errores, motivos,
    calculados_por_sede: calculadosPorSede,
    ...(dryRun ? { dry_run: true, detalle } : {}),
  })
}
