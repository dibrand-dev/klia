// Quien pagó usa Klia hasta que vence su período, aunque cancele. Módulo puro
// (sin base ni Mercado Pago): lo comparten el servidor y la pantalla de Ajustes.

import { diaCalendarioAR } from '@/lib/antropometria/resolverTurno'
import { ARGENTINA_TZ } from '@/lib/timezone'

const MS_POR_DIA = 24 * 60 * 60 * 1000
export const DIAS_GRACIA_SIN_MP = 3
export const PLANES_SIN_VENCIMIENTO = ['bonificado', 'gratis']

// Resultado de consultar next_payment_date en Mercado Pago.
export type RespuestaMP = { ok: true; fecha: string | null } | { ok: false }

export type DecisionAcceso =
  | { accion: 'cortar' }
  | { accion: 'mantener'; hasta: string }
  // MP no respondió y la fecha guardada (`base`) ya pasó.
  | { accion: 'gracia'; hasta: string; base: string }
  | { accion: 'sin_fecha' }

export function formatFechaAcceso(fecha: string): string {
  return new Date(fecha).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: ARGENTINA_TZ,
  })
}

// El día del vencimiento se usa entero: se corta a las 00:00 ART del siguiente.
export function accesoVencido(fecha: string, ahora: Date = new Date()): boolean {
  return diaCalendarioAR(ahora.toISOString()) > diaCalendarioAR(fecha)
}

export function fechaMasLejana(...fechas: Array<string | null | undefined>): string | null {
  return fechas.reduce<string | null>((max, f) => {
    if (!f) return max
    return !max || new Date(f).getTime() > new Date(max).getTime() ? f : max
  }, null)
}

// Única regla de acceso tras una cancelación. Sin `mp` decide solo con lo
// guardado: así la usa el layout, que nunca consulta a Mercado Pago.
export function decidirAcceso(params: {
  moraDesde: string | null
  finSuscripcion: string | null
  finPerfil: string | null
  mp?: RespuestaMP
  ahora?: Date
}): DecisionAcceso {
  const { moraDesde, finSuscripcion, finPerfil, mp, ahora = new Date() } = params

  if (moraDesde) return { accion: 'cortar' }

  const hasta = fechaMasLejana(finSuscripcion, finPerfil, mp?.ok ? mp.fecha : null)
  if (!hasta) return { accion: 'sin_fecha' }
  if (!accesoVencido(hasta, ahora)) return { accion: 'mantener', hasta }

  // Un perfil con fecha posterior a la suscripción ya tuvo su extensión (esta
  // misma gracia, o una manual de OPS): no se vuelve a extender.
  const yaExtendido = !!finPerfil && !!finSuscripcion && new Date(finPerfil) > new Date(finSuscripcion)
  if (mp && !mp.ok && !yaExtendido) {
    const conGracia = new Date(new Date(hasta).getTime() + DIAS_GRACIA_SIN_MP * MS_POR_DIA).toISOString()
    if (!accesoVencido(conGracia, ahora)) return { accion: 'gracia', hasta: conGracia, base: hasta }
  }

  return { accion: 'cortar' }
}
