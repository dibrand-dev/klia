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

export async function POST(req: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()
  const { codigo, plan_slug, vence_en, usos_maximos, limite_pacientes, nota, activo } = body

  if (!codigo || typeof codigo !== 'string' || !codigo.trim()) {
    return NextResponse.json({ error: 'El código es obligatorio' }, { status: 400 })
  }
  if (!plan_slug || typeof plan_slug !== 'string') {
    return NextResponse.json({ error: 'El plan es obligatorio' }, { status: 400 })
  }
  if (!vence_en || typeof vence_en !== 'string') {
    return NextResponse.json({ error: 'La fecha de vencimiento es obligatoria' }, { status: 400 })
  }
  // Entero > 0 o null — vacío usa el límite del plan.
  if (limite_pacientes != null && limite_pacientes !== '') {
    const n = Number(limite_pacientes)
    if (!Number.isInteger(n) || n <= 0) {
      return NextResponse.json({ error: 'Pacientes máx. debe ser un entero mayor a 0' }, { status: 400 })
    }
  }

  const { error } = await serviceClient().from('codigos_plan').insert({
    codigo: codigo.trim().toUpperCase(),
    plan_slug,
    vence_en,
    usos_maximos: usos_maximos != null && usos_maximos !== '' ? Number(usos_maximos) : null,
    limite_pacientes: limite_pacientes != null && limite_pacientes !== '' ? Number(limite_pacientes) : null,
    nota: nota || null,
    activo: activo ?? true,
  })

  if (error) {
    const msg = error.code === '23505' ? 'Ya existe un código con ese nombre' : error.message
    return NextResponse.json({ error: msg }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
