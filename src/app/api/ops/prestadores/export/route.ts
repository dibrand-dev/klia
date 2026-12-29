import { NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import { format } from 'date-fns'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import type { Database, ProfileWithLastSignIn } from '@/types/database'
import { zonedDateArgentina } from '@/lib/timezone'

export const dynamic = 'force-dynamic'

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

const PAGE_SIZE = 1000

// Paginado genérico de a 1000 filas, orden estable por id. Hoy hay más de
// 1000 pacientes — sin esto, el conteo de "Cantidad pacientes" sale mal
// (PostgREST trunca a 1000 filas por default).
async function paginarTodo<T>(fetchPagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const resultado: T[] = []
  let desde = 0
  while (true) {
    const { data, error } = await fetchPagina(desde, desde + PAGE_SIZE - 1)
    if (error) throw new Error('Error paginando datos para el export de prestadores')
    const pagina = data ?? []
    resultado.push(...pagina)
    if (pagina.length < PAGE_SIZE) break
    desde += PAGE_SIZE
  }
  return resultado
}

export async function GET() {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const supabase = createClient()
    const db = serviceClient()

    // admin_get_profiles valida auth.email() por dentro (SECURITY DEFINER)
    // — va con el cliente de sesión, nunca con service role.
    const prestadores = await paginarTodo<ProfileWithLastSignIn>((desde, hasta) =>
      supabase.rpc('admin_get_profiles', { p_search: null }).order('id', { ascending: true }).range(desde, hasta),
    )

    const telefonos = await paginarTodo<{ id: string; telefono: string | null }>((desde, hasta) =>
      db.from('profiles').select('id, telefono').order('id', { ascending: true }).range(desde, hasta),
    )
    const telefonoPorId = new Map(telefonos.map((p) => [p.id, p.telefono]))

    const pacientesActivos = await paginarTodo<{ terapeuta_id: string }>((desde, hasta) =>
      db.from('pacientes').select('terapeuta_id').eq('activo', true).order('id', { ascending: true }).range(desde, hasta),
    )
    const cantidadPorTerapeuta = new Map<string, number>()
    for (const p of pacientesActivos) {
      cantidadPorTerapeuta.set(p.terapeuta_id, (cantidadPorTerapeuta.get(p.terapeuta_id) ?? 0) + 1)
    }

    const filas = prestadores.map((p) => ({
      'Nombre y Apellido': `${p.nombre} ${p.apellido}`,
      Especialidad: p.especialidad ?? '',
      Email: p.email,
      Teléfono: telefonoPorId.get(p.id) ?? '',
      'Cantidad pacientes': cantidadPorTerapeuta.get(p.id) ?? 0,
      'Último acceso': p.last_sign_in_at ? format(zonedDateArgentina(p.last_sign_in_at), 'dd/MM/yyyy HH:mm') : 'Nunca',
    }))

    const columnas = ['Nombre y Apellido', 'Especialidad', 'Email', 'Teléfono', 'Cantidad pacientes', 'Último acceso']
    const ws = XLSX.utils.json_to_sheet(filas, { header: columnas })

    // Teléfono como texto — nunca que Excel lo interprete como número.
    for (let r = 2; r <= filas.length + 1; r++) {
      const cell = ws[`D${r}`]
      if (cell) cell.t = 's'
    }

    ws['!cols'] = [{ wch: 28 }, { wch: 20 }, { wch: 30 }, { wch: 16 }, { wch: 18 }, { wch: 18 }]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Prestadores')

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
    const fechaArgentina = format(zonedDateArgentina(new Date().toISOString()), 'yyyy-MM-dd')

    return new NextResponse(new Blob([Uint8Array.from(buffer)]), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="prestadores-klia-${fechaArgentina}.xlsx"`,
      },
    })
  } catch {
    // Nunca un Excel parcial — cualquier falla en cualquiera de las tres
    // consultas corta acá, antes de armar el libro.
    console.error('[ops/prestadores/export] error inesperado')
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
