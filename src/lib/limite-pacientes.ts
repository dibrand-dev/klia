// Reconoce el error que lanza el trigger de la tabla pacientes al superar el
// tope de pacientes activos del plan (SQLSTATE P0001, message
// 'limite_pacientes_alcanzado', detail JSON {"activos":N,"limite":N}).
// Aplica tanto a un INSERT como a reactivar (activo false → true).

import { serviceClient } from '@/lib/supabase/service'

export interface LimitePacientesInfo {
  activos: number
  limite: number
}

interface ErrorConDetalle {
  message?: string | null
  details?: string | null
  code?: string | null
}

// Devuelve el detalle parseado si el error es el del trigger de tope, o null
// si es cualquier otro error (DB caída, columna inválida, etc. — esos siguen
// su manejo genérico de siempre, este helper no los toca).
export function parseLimitePacientesError(error: ErrorConDetalle | null | undefined): LimitePacientesInfo | null {
  if (!error) return null
  if (error.message !== 'limite_pacientes_alcanzado') return null

  if (error.details) {
    try {
      const parsed = JSON.parse(error.details) as Partial<LimitePacientesInfo>
      if (typeof parsed.activos === 'number' && typeof parsed.limite === 'number') {
        return { activos: parsed.activos, limite: parsed.limite }
      }
    } catch {
      // detail no vino como JSON parseable — sigue siendo el error correcto,
      // solo sin el detalle numérico (se completa con 0 más abajo).
    }
  }
  return { activos: 0, limite: 0 }
}

// Mensaje en español rioplatense, listo para mostrar tal cual. Archivar un
// paciente libera un lugar — se lo decimos siempre, no solo cuando sabemos
// el número exacto de activos/límite.
export function mensajeLimitePacientes(info: LimitePacientesInfo): string {
  const limite = info.limite > 0 ? info.limite : 20
  return `Llegaste al límite de ${limite} pacientes activos de tu plan. Para cargar más pacientes, pasá a un plan pago. Si pasás un paciente a Inactivo, liberás un lugar.`
}

// Límite efectivo de un profesional: profiles.limite_pacientes_override si
// está seteado (lo fija canjear_codigo_plan según el código canjeado),
// si no planes.limite_pacientes del plan actual. Mismo cálculo que el
// trigger enforce_limite_pacientes en SQL (coalesce(override, plan_limite))
// — nunca duplicar la fórmula sin este comentario al lado.
async function limiteEfectivo(
  db: ReturnType<typeof serviceClient>,
  terapeutaId: string,
): Promise<{ plan: string; limite: number } | null> {
  const { data: profile } = await db.from('profiles').select('plan, limite_pacientes_override').eq('id', terapeutaId).maybeSingle()
  const plan = profile?.plan
  if (!plan) return null

  const { data: planRow } = await db.from('planes').select('limite_pacientes').eq('slug', plan).maybeSingle()
  const limite = profile?.limite_pacientes_override ?? planRow?.limite_pacientes
  if (limite == null) return null
  return { plan, limite }
}

// Chequeo PREVIO (sin escribir nada) para el flujo de reserva pública: lee
// cuántos pacientes activos tiene hoy el profesional y el tope efectivo, y
// devuelve el detalle si ya está en el tope. El caller decide si ese tope
// importa para este request puntual (reactivar/crear un paciente nuevo sí;
// reusar uno ya activo no cambia el conteo, nunca bloquea).
// Mismo criterio que el trigger de la tabla: bloquea cuando activos >= limite
// (agregar uno más pasaría el tope), nunca con límite efectivo null (sin tope).
export async function excedeLimitePacientes(
  db: ReturnType<typeof serviceClient>,
  terapeutaId: string,
): Promise<LimitePacientesInfo | null> {
  const efectivo = await limiteEfectivo(db, terapeutaId)
  if (!efectivo) return null

  const { count } = await db
    .from('pacientes')
    .select('id', { count: 'exact', head: true })
    .eq('terapeuta_id', terapeutaId)
    .eq('activo', true)

  const activos = count ?? 0
  if (activos >= efectivo.limite) return { activos, limite: efectivo.limite }
  return null
}

// Nivel de aviso de cupo para la lista de Pacientes (plan Gratis) — nunca
// hardcodear 15/18: se calcula el porcentaje sobre el límite efectivo real,
// que puede variar por código canjeado (limite_pacientes_override).
export function nivelCupoPacientes(activos: number, limite: number): 'warn' | 'danger' | null {
  if (limite <= 0) return null
  const pct = activos / limite
  if (pct >= 0.9) return 'danger'
  if (pct >= 0.75) return 'warn'
  return null
}

const AVISO_LIMITE_COOLDOWN_DIAS = 30

// Dedupe del mail al profesional avisando que un pago no se pudo confirmar
// por tope de pacientes: como máximo uno cada 30 días por profesional,
// chequeando directo contra email_log (tipo='limite_pacientes') en vez de un
// flag en profiles — no hay un único "evento" que resetear, puede volver a
// pasar con otra reserva distinta.
export async function yaAvisoLimitePacientesReciente(
  db: ReturnType<typeof serviceClient>,
  terapeutaId: string,
): Promise<boolean> {
  const desde = new Date(Date.now() - AVISO_LIMITE_COOLDOWN_DIAS * 24 * 60 * 60 * 1000).toISOString()
  const { data } = await db
    .from('email_log')
    .select('id')
    .eq('terapeuta_id', terapeutaId)
    .eq('tipo', 'limite_pacientes')
    .gte('enviado_at', desde)
    .limit(1)
    .maybeSingle()
  return !!data
}
