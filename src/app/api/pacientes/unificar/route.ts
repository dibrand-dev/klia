import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { serviceClient } from '@/lib/supabase/service'
import { normalizarDni } from '@/lib/pacientes/duplicados'
import { mapearErrorUnificar } from '@/lib/pacientes/unificar'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) return NextResponse.json({ error: 'no_autenticado' }, { status: 401 })
  if (efectivo.esColaborador) return NextResponse.json({ error: 'no_autorizado' }, { status: 403 })

  const body = await req.json() as { quedaId?: string; absorbidaId?: string; elecciones?: Record<string, 'queda' | 'absorbida'> }
  const { quedaId, absorbidaId, elecciones } = body
  if (!quedaId || !absorbidaId) return NextResponse.json({ error: 'faltan_parametros' }, { status: 400 })

  // Nunca confiar en los ids del cliente sin verificar que las dos fichas
  // son del profesional efectivo — revalidado acá, aunque comparar/ ya lo
  // haya hecho antes: ese paso pudo quedar viejo (otra pestaña, caché).
  const db = serviceClient()
  if (quedaId === absorbidaId) {
    return NextResponse.json({ error: 'fusion_misma_ficha', mensaje: 'No se puede unificar una ficha con ella misma.' }, { status: 400 })
  }

  const { data: fichas } = await db
    .from('pacientes')
    .select('id, dni')
    .in('id', [quedaId, absorbidaId])
    .eq('terapeuta_id', efectivo.terapeutaId)

  if (!fichas || fichas.length !== 2) {
    return NextResponse.json({ error: 'fusion_ficha_no_encontrada', mensaje: 'No encontramos una de las dos fichas.' }, { status: 404 })
  }

  const dniQueda = normalizarDni(fichas.find((f) => f.id === quedaId)?.dni)
  const dniAbsorbida = normalizarDni(fichas.find((f) => f.id === absorbidaId)?.dni)
  if (dniQueda && dniAbsorbida && dniQueda !== dniAbsorbida) {
    return NextResponse.json({ error: 'fusion_dni_distinto', mensaje: 'Las fichas tienen DNI distinto — no se pueden unificar así.' }, { status: 409 })
  }

  const { data, error } = await db.rpc('unificar_pacientes', {
    p_terapeuta_id: efectivo.terapeutaId,
    p_queda_id: quedaId,
    p_absorbido_id: absorbidaId,
    p_elecciones: elecciones ?? {},
  })

  // Los archivos físicos quedan en la carpeta de Drive de la ficha
  // absorbida; solo cambia la referencia en archivos_paciente (links por
  // file_id persisten).
  if (error) {
    const { codigo, mensaje } = mapearErrorUnificar(error.message)
    const status = codigo === 'fusion_dni_distinto' ? 409 : codigo === 'fusion_ficha_no_encontrada' ? 404 : 400
    return NextResponse.json({ error: codigo, mensaje }, { status })
  }

  return NextResponse.json({
    fusionId: data?.fusion_id ?? null,
    pacienteId: data?.paciente_id ?? quedaId,
    movidos: data?.movidos ?? {},
  })
}
