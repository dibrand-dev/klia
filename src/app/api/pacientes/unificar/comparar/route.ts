import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { serviceClient } from '@/lib/supabase/service'
import { normalizarDni } from '@/lib/pacientes/duplicados'
import { codigoPaciente } from '@/lib/pacientes/codigo'
import { categorizarCampos, bucketizarResumen, type FichaParaComparar } from '@/lib/pacientes/unificar'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const SELECT_FICHA = `
  id, nombre, apellido, dni, fecha_nacimiento, telefono, email, genero,
  nacionalidad, estado_civil, domicilio, ocupacion,
  contacto_emergencia_nombre, contacto_emergencia_telefono,
  modalidad_tratamiento, frecuencia_sesiones, honorarios, moneda_preferida,
  cobrar_inasistencias, notas, motivo_consulta,
  obra_social, os_nombre_libre, os_config_id
`

export async function GET(req: NextRequest) {
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) return NextResponse.json({ error: 'no_autenticado' }, { status: 401 })
  if (efectivo.esColaborador) return NextResponse.json({ error: 'no_autorizado' }, { status: 403 })

  const quedaId = req.nextUrl.searchParams.get('queda')
  const otraId = req.nextUrl.searchParams.get('otra')
  if (!quedaId || !otraId) return NextResponse.json({ error: 'faltan_parametros' }, { status: 400 })
  if (quedaId === otraId) return NextResponse.json({ error: 'fusion_misma_ficha' }, { status: 400 })

  const db = serviceClient()
  const [{ data: fichaActual }, { data: fichaOtra }] = await Promise.all([
    db.from('pacientes').select(SELECT_FICHA).eq('id', quedaId).eq('terapeuta_id', efectivo.terapeutaId).maybeSingle(),
    db.from('pacientes').select(SELECT_FICHA).eq('id', otraId).eq('terapeuta_id', efectivo.terapeutaId).maybeSingle(),
  ])
  if (!fichaActual || !fichaOtra) return NextResponse.json({ error: 'fusion_ficha_no_encontrada' }, { status: 404 })

  const dniActual = normalizarDni(fichaActual.dni)
  const dniOtra = normalizarDni(fichaOtra.dni)
  const dniDistinto = !!dniActual && !!dniOtra && dniActual !== dniOtra

  const base = {
    fichaActual: { id: fichaActual.id, nombre: fichaActual.nombre, apellido: fichaActual.apellido, codigoPaciente: codigoPaciente(fichaActual.id), dni: fichaActual.dni },
    otraFicha: { id: fichaOtra.id, nombre: fichaOtra.nombre, apellido: fichaOtra.apellido, codigoPaciente: codigoPaciente(fichaOtra.id), dni: fichaOtra.dni },
  }

  if (dniDistinto) {
    return NextResponse.json({ bloqueado: true, motivo: 'dni_distinto', ...base })
  }

  const [{ data: resumenActual }, { data: resumenOtra }] = await Promise.all([
    db.rpc('resumen_ficha_paciente', { p_terapeuta_id: efectivo.terapeutaId, p_paciente_id: fichaActual.id }),
    db.rpc('resumen_ficha_paciente', { p_terapeuta_id: efectivo.terapeutaId, p_paciente_id: fichaOtra.id }),
  ])

  const categorizacion = categorizarCampos(fichaActual as FichaParaComparar, fichaOtra as FichaParaComparar)

  return NextResponse.json({
    bloqueado: false,
    fichaActual: { ...base.fichaActual, resumen: bucketizarResumen(resumenActual ?? {}) },
    otraFicha: { ...base.otraFicha, resumen: bucketizarResumen(resumenOtra ?? {}) },
    ...categorizacion,
  })
}
