import { createClient } from '@/lib/supabase/server'
import { mpPublicKey } from '@/lib/mercadopago'
import PlanesClient from './PlanesClient'

export type ModuloItem = {
  modulo_id: string
  nombre: string
  descripcion: string | null
  planes: string[]
  limite_por_plan: Record<string, string> | null
}

export type PlanPrecio = {
  slug: string
  nombre: string
  precio_mensual: number
  precio_anual_mensual: number | null
}

export default async function PlanesPage() {
  const supabase = createClient()
  const [{ data: { user } }, { data }, { data: planesData }] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from('modulos_config')
      .select('modulo_id, nombre, descripcion, planes, limite_por_plan')
      .eq('activo', true)
      .order('modulo_id'),
    // Fuente única de precios — nunca hardcodear (ver CLAUDE.md). Policy
    // authenticated_select_public_active_plans además permite leer esto
    // sin sesión.
    supabase
      .from('planes')
      .select('slug, nombre, precio_mensual, precio_anual_mensual')
      .eq('es_publico', true)
      .eq('activo', true)
      .order('precio_mensual'),
  ])

  const planes = (planesData ?? [])
    .filter((p): p is { slug: string; nombre: string; precio_mensual: number; precio_anual_mensual: number | null } => !!p.slug)
    .map((p) => ({
      slug: p.slug,
      nombre: p.nombre,
      precio_mensual: Number(p.precio_mensual),
      precio_anual_mensual: p.precio_anual_mensual != null ? Number(p.precio_anual_mensual) : null,
    })) as PlanPrecio[]

  return (
    <PlanesClient
      mpPublicKey={mpPublicKey}
      modulos={(data ?? []) as ModuloItem[]}
      planes={planes}
      userEmail={user?.email ?? null}
    />
  )
}
