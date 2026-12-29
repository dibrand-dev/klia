import { formatearLimite } from './limites'

export type ModuloConLimite = {
  modulo_id: string
  nombre: string
  planes: string[]
  limite_por_plan: Record<string, string> | null
}

// Texto de límite ya formateado para un módulo+plan, o null si el módulo no
// tiene límite configurado para ese plan.
export function limiteTexto(modulo: ModuloConLimite, planSlug: string): string | null {
  const raw = modulo.limite_por_plan?.[planSlug]
  return raw ? formatearLimite(raw) : null
}

// Módulos a mostrar en la card de un plan respecto del plan anterior (tier
// inmediatamente más barato, o null si es el primero): un módulo entra si es
// nuevo en este plan, o si ya estaba pero su límite cambió respecto del plan
// anterior (ej. Sedes: 1 → 3 → Ilimitadas). Todo sale de `modulos`/`planes` —
// nunca una lista fija.
export function modulosNuevosPlan(
  modulos: ModuloConLimite[],
  planSlug: string,
  planAnteriorSlug: string | null,
): Array<{ modulo: ModuloConLimite; limite: string | null }> {
  return modulos
    .filter((m) => m.planes.includes(planSlug))
    .filter((m) => {
      const esNuevo = !planAnteriorSlug || !m.planes.includes(planAnteriorSlug)
      if (esNuevo) return true
      const limiteActual = limiteTexto(m, planSlug)
      const limiteAnterior = planAnteriorSlug ? limiteTexto(m, planAnteriorSlug) : null
      return limiteActual !== null && limiteActual !== limiteAnterior
    })
    .map((modulo) => ({ modulo, limite: limiteTexto(modulo, planSlug) }))
}
