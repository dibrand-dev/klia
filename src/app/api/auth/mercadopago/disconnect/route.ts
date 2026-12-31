import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { borrarCredencialesMp } from '@/lib/mp-credenciales'

export async function POST() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  // Una asistente ve la conexión de su profesional, pero no la puede desconectar.
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo || efectivo.esColaborador) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  }

  await borrarCredencialesMp(user.id)

  const { error } = await supabase.from('profiles').update({
    mp_user_id: null,
    mp_email: null,
    mp_nombre: null,
  } as never).eq('id', user.id)
  if (error) {
    console.error('[mercadopago/disconnect] no se pudo actualizar el perfil', user.id, error.code, error.message)
    return NextResponse.json({ error: 'No se pudo desconectar' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
