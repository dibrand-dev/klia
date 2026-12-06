import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { serviceClient } from '@/lib/supabase/service'
import { escaparIlike } from '@/lib/pacientes/duplicados'
import { codigoPaciente } from '@/lib/pacientes/codigo'
import { motivosYBloqueo, MOTIVO_LABEL, type MotivoMatch } from '@/lib/pacientes/unificar'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const LIMITE_DEFAULT = 20

type FilaPaciente = {
  id: string
  nombre: string
  apellido: string
  dni: string | null
  telefono: string | null
  email: string | null
  activo: boolean
}

type ResultadoDuplicado = {
  id: string
  nombre: string
  apellido: string
  codigoPaciente: string
  dni: string | null
  activo: boolean
  cantidadTurnos: number
  dniDistinto: boolean
  motivos: { clave: MotivoMatch; label: string }[]
}

async function contarTurnos(db: ReturnType<typeof serviceClient>, pacienteId: string): Promise<number> {
  const { count } = await db.from('turnos').select('id', { count: 'exact', head: true }).eq('paciente_id', pacienteId)
  return count ?? 0
}

async function armarResultado(
  db: ReturnType<typeof serviceClient>,
  actual: FilaPaciente,
  candidatos: FilaPaciente[],
  conMotivos: boolean,
): Promise<ResultadoDuplicado[]> {
  const cantidades = await Promise.all(candidatos.map((c) => contarTurnos(db, c.id)))
  return candidatos.map((c, i) => {
    const { motivos, dniDistinto } = motivosYBloqueo(actual, c)
    return {
      id: c.id,
      nombre: c.nombre,
      apellido: c.apellido,
      codigoPaciente: codigoPaciente(c.id),
      dni: c.dni,
      activo: c.activo,
      cantidadTurnos: cantidades[i],
      dniDistinto,
      motivos: conMotivos ? motivos.map((clave) => ({ clave, label: MOTIVO_LABEL[clave] })) : [],
    }
  })
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) return NextResponse.json({ error: 'no_autenticado' }, { status: 401 })
  if (efectivo.esColaborador) return NextResponse.json({ error: 'no_autorizado' }, { status: 403 })

  const db = serviceClient()
  const { data: actual } = await db
    .from('pacientes')
    .select('id, nombre, apellido, dni, telefono, email, activo')
    .eq('id', params.id)
    .eq('terapeuta_id', efectivo.terapeutaId)
    .maybeSingle()

  if (!actual) return NextResponse.json({ error: 'ficha_no_encontrada' }, { status: 404 })

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim()
  const limite = Math.max(1, Math.min(50, Number(req.nextUrl.searchParams.get('limit')) || LIMITE_DEFAULT))
  const cursor = Math.max(0, Number(req.nextUrl.searchParams.get('cursor')) || 0)

  if (q) {
    // Búsqueda a mano: filtra en la consulta (nunca trae todo a memoria),
    // mismo patrón de .or() encadenado por palabra que ListaPacientes.tsx.
    let query = db
      .from('pacientes')
      .select('id, nombre, apellido, dni, telefono, email, activo', { count: 'exact' })
      .eq('terapeuta_id', efectivo.terapeutaId)
      .neq('id', actual.id)

    for (const palabra of q.split(/\s+/).filter(Boolean)) {
      const p = escaparIlike(palabra)
      query = query.or(`nombre.ilike.%${p}%,apellido.ilike.%${p}%,dni.ilike.%${p}%,telefono.ilike.%${p}%,email.ilike.%${p}%`)
    }

    const { data, count } = await query.order('apellido').order('id').range(cursor, cursor + limite - 1)
    const items = await armarResultado(db, actual, data ?? [], false)
    const hasMore = count != null ? cursor + limite < count : (data ?? []).length === limite

    return NextResponse.json({ items, hasMore, nextCursor: hasMore ? String(cursor + limite) : null })
  }

  // Sin búsqueda: posibles duplicados por DNI/teléfono/nombre/email contra
  // toda la cartera (igual que buscarCandidatosDedupe — no hay forma de
  // filtrar "nombre compatible" o "últimos 8 dígitos del teléfono" en SQL).
  const PAGE_SIZE = 1000
  const todos: FilaPaciente[] = []
  let from = 0
  while (true) {
    const { data } = await db
      .from('pacientes')
      .select('id, nombre, apellido, dni, telefono, email, activo')
      .eq('terapeuta_id', efectivo.terapeutaId)
      .neq('id', actual.id)
      .order('id')
      .range(from, from + PAGE_SIZE - 1)
    todos.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  const conMotivo = todos
    .map((c) => ({ candidato: c, ...motivosYBloqueo(actual, c) }))
    .filter((r) => r.motivos.length > 0)
    // Más motivos en común primero — las coincidencias más fuertes arriba.
    .sort((x, y) => y.motivos.length - x.motivos.length)
    .map((r) => r.candidato)

  const pagina = conMotivo.slice(cursor, cursor + limite)
  const items = await armarResultado(db, actual, pagina, true)
  const hasMore = cursor + limite < conMotivo.length

  return NextResponse.json({ items, hasMore, nextCursor: hasMore ? String(cursor + limite) : null })
}
