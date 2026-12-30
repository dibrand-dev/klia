// Lecturas y cancelación de una suscripción en Mercado Pago.

import { Payment } from 'mercadopago'
import { mpClient, mpAccessToken, preApproval } from '@/lib/mercadopago'
import type { RespuestaMP } from '@/lib/suscripcion/acceso'

const TIMEOUT_MS = 8000

export type DetallePago = Pick<
  Awaited<ReturnType<InstanceType<typeof Payment>['get']>>,
  'status' | 'status_detail' | 'transaction_amount' | 'transaction_details' | 'date_approved' | 'date_created'
>

type AuthorizedPaymentSearchItem = {
  id: number
  payment?: { id?: number }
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
      {
        headers: { Authorization: `Bearer ${mpAccessToken}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      },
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

// Estado de cada pago de la suscripción según MP. Lanza si no se pudo leer todo.
export async function buscarEstadosDePago(preapprovalId: string): Promise<string[]> {
  const cobros = await buscarTodosLosAuthorizedPayments(preapprovalId)
  const ids = cobros.flatMap((c) => (c.payment?.id ? [c.payment.id] : []))
  const pagos = await Promise.all(ids.map(obtenerPago))
  return pagos.map((p) => p.status ?? 'desconocido')
}

// Fecha del próximo cobro según MP — la sigue informando después de cancelar.
export async function consultarFechaMP(preapprovalId: string | null): Promise<RespuestaMP> {
  if (!preapprovalId) return { ok: false }
  try {
    const detail = await preApproval.get({ id: preapprovalId })
    return { ok: true, fecha: detail.next_payment_date ?? null }
  } catch (err) {
    console.error('[suscripcion] no se pudo obtener next_payment_date', preapprovalId, err)
    return { ok: false }
  }
}

// Lanza si la suscripción puede seguir viva en MP. Que ya estuviera cancelada
// (MP rechaza el cambio) no es un error.
export async function cancelarPreapproval(preapprovalId: string): Promise<void> {
  try {
    await preApproval.update({ id: preapprovalId, body: { status: 'cancelled' } })
  } catch (err) {
    const detail = await preApproval.get({ id: preapprovalId })
    if (detail.status !== 'cancelled') throw err
  }
}
