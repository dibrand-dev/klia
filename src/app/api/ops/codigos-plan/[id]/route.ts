import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

function serviceClient() {
  return createServiceClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

async function getAdminUser() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('admin_users')
    .select('id')
    .eq('email', user.email ?? '')
    .eq('activo', true)
    .single()
  return data ?? null
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { codigo, plan_slug, vence_en, usos_maximos, limite_pacientes, nota, activo } = body

  // Entero > 0 o null — vacío usa el límite del plan.
  if (limite_pacientes !== undefined && limite_pacientes != null && limite_pacientes !== '') {
    const n = Number(limite_pacientes)
    if (!Number.isInteger(n) || n <= 0) {
      return NextResponse.json({ error: 'Pacientes máx. debe ser un entero mayor a 0' }, { status: 400 })
    }
  }

  const updateData: Record<string, unknown> = {}
  if (codigo !== undefined) updateData.codigo = String(codigo).trim().toUpperCase()
  if (plan_slug !== undefined) updateData.plan_slug = plan_slug
  if (vence_en !== undefined) updateData.vence_en = vence_en
  if (usos_maximos !== undefined) updateData.usos_maximos = usos_maximos != null && usos_maximos !== '' ? Number(usos_maximos) : null
  if (limite_pacientes !== undefined) updateData.limite_pacientes = limite_pacientes != null && limite_pacientes !== '' ? Number(limite_pacientes) : null
  if (nota !== undefined) updateData.nota = nota || null
  if (activo !== undefined) updateData.activo = activo

  const { error } = await serviceClient().from('codigos_plan').update(updateData).eq('id', params.id)
  if (error) {
    const msg = error.code === '23505' ? 'Ya existe un código con ese nombre' : error.message
    return NextResponse.json({ error: msg }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const supabase = serviceClient()

  const { data: codigo, error: fetchError } = await supabase
    .from('codigos_plan')
    .select('id, codigo, usos_actuales')
    .eq('id', params.id)
    .single()

  if (fetchError || !codigo) {
    return NextResponse.json({ error: 'Código no encontrado' }, { status: 404 })
  }

  if (codigo.usos_actuales > 0) {
    return NextResponse.json(
      { error: `Este código ya fue usado por ${codigo.usos_actuales} profesional(es), no se puede eliminar — desactivalo en su lugar` },
      { status: 409 },
    )
  }

  const { error } = await supabase.from('codigos_plan').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
