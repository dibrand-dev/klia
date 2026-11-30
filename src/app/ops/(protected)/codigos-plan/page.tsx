import { requireAdminUser } from '@/lib/ops/auth'
import { createClient } from '@/lib/supabase/server'
import CodigosPlanClient from '@/components/ops/CodigosPlanClient'
import type { CodigoPlan } from '@/types/database'

export const metadata = { title: 'Códigos de plan — Klia Ops' }

export type PlanOption = { slug: string; nombre: string; limite_pacientes: number | null }

export default async function CodigosPlanPage() {
  await requireAdminUser()
  const supabase = createClient()

  const [{ data: codigosData }, { data: planesData }] = await Promise.all([
    supabase.from('codigos_plan').select('*').order('created_at', { ascending: false }),
    // Solo planes no públicos (ej. Gratis, Bonificado) — un código de plan
    // nunca canjea uno de los planes de pago estándar, esos se contratan
    // por Mercado Pago.
    supabase.from('planes').select('slug, nombre, limite_pacientes').eq('es_publico', false).order('nombre'),
  ])

  const planes = (planesData ?? []).filter((p): p is PlanOption => !!p.slug) as PlanOption[]

  return (
    <div className="px-6 md:px-8 pt-8 pb-20 max-w-[1200px]">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-on-surface tracking-tight">Códigos de plan</h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Códigos que un profesional canjea desde su cuenta para pasar a un plan no público (ej. Gratis).
        </p>
      </div>

      <CodigosPlanClient
        codigosIniciales={(codigosData ?? []) as CodigoPlan[]}
        planes={planes}
      />
    </div>
  )
}
