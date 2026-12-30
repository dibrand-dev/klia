// Conciliación de pagos por polling contra authorized_payments, la fuente de
// verdad real de MP. La usan el cron diario (todas las suscripciones) y el de
// cada 10 minutos (solo las recién creadas que todavía no tienen ningún pago).

import { Payment } from 'mercadopago'
import { mpClient, mpAccessToken } from '@/lib/mercadopago'
import { registrarPagoSuscripcion } from '@/lib/suscripcion/pagos'
import type { serviceClient } from '@/lib/supabase/service'

type Db = ReturnType<typeof serviceClient>

export const VENTANA_HORAS = 48

export type DetallePago = Pick<
  Awaited<ReturnType<InstanceType<typeof Payment>['get']>>,
  'status' | 'status_detail' | 'transaction_amount' | 'transaction_details' | 'date_approved' | 'date_created'
>

type AuthorizedPaymentSearchItem = {
  id: number
  payment?: { id?: number }
}

export type SuscripcionConciliable = {
  id: string
  terapeuta_id: string
  plan: string | null
  mp_preapproval_id: string
}

export function dentroDeVentana(fecha: string | null | undefined, ahora: number = Date.now()): boolean {
  if (!fecha) return false
  return ahora - new Date(fecha).getTime() < VENTANA_HORAS * 60 * 60 * 1000
}

export function obtenerPago(paymentId: number): Promise<DetallePago> {
  return new Payment(mpClient).get({ id: paymentId })
}

// Sin &limit (ver fix en el webhook: MP responde 400 "Invalid value for
// limit" en este endpoint) — se pagina por offset, avanzando por la
// cantidad real de resultados devueltos en cada página, hasta que vuelve
// una página vacía o se alcanza paging.total si MP lo informa.
export async function buscarTodosLosAuthorizedPayments(preapprovalId: string): Promise<AuthorizedPaymentSearchItem[]> {
  const resultado: AuthorizedPaymentSearchItem[] = []
  let offset = 0

  while (true) {
    const res = await fetch(
      `https://api.mercadopago.com/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}&offset=${offset}`,
      { headers: { Authorization: `Bearer ${mpAccessToken}` }, cache: 'no-store' },
    )
    if (!res.ok) {
      throw new Error(`MP authorized_payments/search (preapproval ${preapprovalId}) respondió ${res.status}`)
    }
    const data = (await res.json()) as { results?: AuthorizedPaymentSearchItem[]; paging?: { total?: number } }
    const pagina = Array.isArray(data.results) ? data.results : []
    resultado.push(...pagina)

    if (pagina.length === 0) break
    offset += pagina.length
    if (typeof data.paging?.total === 'number' && resultado.length >= data.paging.total) break
  }

  return resultado
}

type Deps = {
  buscarAuthorizedPayments: typeof buscarTodosLosAuthorizedPayments
  obtenerPago: typeof obtenerPago
  registrarPago: typeof registrarPagoSuscripcion
}
const depsReales: Deps = {
  buscarAuthorizedPayments: buscarTodosLosAuthorizedPayments,
  obtenerPago,
  registrarPago: registrarPagoSuscripcion,
}

export type ResultadoConciliacion = { pagosConciliados: number; pagosSaltados: number; errores: number }

// Nunca lanza: una suscripción que falla no corta el resto de la corrida.
export async function conciliarSuscripcion(
  db: Db,
  sub: SuscripcionConciliable,
  opciones: { evaluarMora: boolean },
  deps: Deps = depsReales,
): Promise<ResultadoConciliacion> {
  const r: ResultadoConciliacion = { pagosConciliados: 0, pagosSaltados: 0, errores: 0 }

  try {
    const authorizedPayments = await deps.buscarAuthorizedPayments(sub.mp_preapproval_id)

    for (const ap of authorizedPayments) {
      const paymentId = ap.payment?.id
      if (!paymentId) {
        // Un authorized_payment puede existir sin pago asociado todavía
        // (cobro programado a futuro que aún no se intentó) — nada que
        // conciliar.
        console.error('[conciliacion] authorized_payment sin payment.id, se salta', ap.id)
        r.pagosSaltados++
        continue
      }

      try {
        const pago = await deps.obtenerPago(paymentId)
        const guardado = await deps.registrarPago(
          db,
          {
            terapeuta_id: sub.terapeuta_id,
            suscripcion_id: sub.id,
            mp_payment_id: String(paymentId),
            mp_preapproval_id: sub.mp_preapproval_id,
            plan: sub.plan,
            monto_bruto: pago.transaction_amount ?? 0,
            monto_neto: pago.transaction_details?.net_received_amount ?? null,
            estado: pago.status ?? 'desconocido',
            fecha_pago: pago.date_approved ?? pago.date_created ?? new Date().toISOString(),
            raw: pago as unknown as Record<string, unknown>,
          },
          opciones,
        )
        if (guardado) r.pagosConciliados++
        else r.errores++
      } catch (err) {
        console.error('[conciliacion] error conciliando un payment', paymentId, err)
        r.errores++
      }
    }
  } catch (err) {
    console.error('[conciliacion] error conciliando suscripcion', sub.id, err)
    r.errores++
  }

  return r
}

// Primer cobro que el webhook no pudo registrar. Lanza si falla la base.
export async function buscarSuscripcionesSinPago(db: Db, ahora: number = Date.now()): Promise<SuscripcionConciliable[]> {
  const desde = new Date(ahora - VENTANA_HORAS * 60 * 60 * 1000).toISOString()
  const { data: subs, error } = await db
    .from('suscripciones')
    .select('id, terapeuta_id, plan, mp_preapproval_id')
    .not('mp_preapproval_id', 'is', null)
    .in('estado', ['authorized', 'cancelled'])
    .gte('created_at', desde)
  if (error) throw error
  if (!subs || subs.length === 0) return []

  const { data: pagos, error: errPagos } = await db
    .from('pagos_suscripcion')
    .select('suscripcion_id')
    .in('suscripcion_id', subs.map((s) => s.id))
  if (errPagos) throw errPagos

  const conPago = new Set((pagos ?? []).map((p) => p.suscripcion_id))
  return subs.flatMap((s) =>
    s.mp_preapproval_id && !conPago.has(s.id) ? [{ ...s, mp_preapproval_id: s.mp_preapproval_id }] : [],
  )
}

export async function conciliarPagosRecientes(db: Db, deps: Deps = depsReales) {
  const pendientes = await buscarSuscripcionesSinPago(db)
  const total = { pendientes: pendientes.length, pagosConciliados: 0, pagosSaltados: 0, errores: 0 }
  for (const sub of pendientes) {
    // Sin mora: si el primer cobro fue rechazado, la evalúa el cron diario.
    const r = await conciliarSuscripcion(db, sub, { evaluarMora: false }, deps)
    total.pagosConciliados += r.pagosConciliados
    total.pagosSaltados += r.pagosSaltados
    total.errores += r.errores
  }
  return total
}
