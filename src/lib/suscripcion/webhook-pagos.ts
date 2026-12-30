// Avisos de MP sobre cobros: subscription_authorized_payment y payment. Lanzar
// ErrorReintentable hace que el webhook responda 500 y MP vuelva a mandar el
// aviso; si la función termina normalmente, MP lo da por recibido.

import { mpAccessToken } from '@/lib/mercadopago'
import { registrarPagoSuscripcion, type DatosPagoSuscripcion } from '@/lib/suscripcion/pagos'
import { dentroDeVentana } from '@/lib/suscripcion/conciliacion'
import { obtenerPago, type DetallePago } from '@/lib/suscripcion/mp'
import type { serviceClient } from '@/lib/supabase/service'

type Db = ReturnType<typeof serviceClient>

export class ErrorReintentable extends Error {}

class ErrorMP extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

// MP corta a los 22 segundos.
const TIMEOUT_MS = 8000

function statusMP(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}

// Sin status no hubo respuesta de MP: timeout o corte de red.
function esTransitorio(err: unknown): boolean {
  const status = statusMP(err)
  return status === undefined || status >= 500 || status === 429
}

export type AuthorizedPayment = {
  id: number
  preapproval_id: string
  debit_date?: string
  date_created?: string
  payment?: { id?: number; status?: string; transaction_amount?: number | null }
}

async function getMP<T>(ruta: string): Promise<T> {
  const res = await fetch(`https://api.mercadopago.com${ruta}`, {
    headers: { Authorization: `Bearer ${mpAccessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new ErrorMP(`MP ${ruta} respondió ${res.status}: ${body}`, res.status)
  }
  return res.json() as Promise<T>
}

// El SDK de mercadopago no tiene un cliente dedicado para el recurso
// "authorized_payments" (los cobros recurrentes de una preapproval) — es el
// único que devuelve `preapproval_id` directo, así que se consulta con fetch
// crudo contra la REST API. El `Payment` del SDK sí trae `transaction_details`
// (para el monto neto) pero no el link a la preapproval.
function obtenerAuthorizedPayment(id: string) {
  return getMP<AuthorizedPayment>(`/authorized_payments/${encodeURIComponent(id)}`)
}

// Sin &limit — MP responde 400 "Invalid value for limit" en este endpoint (a
// diferencia de otros recursos de la API donde sí se acepta).
async function buscarAuthorizedPayments(preapprovalId: string): Promise<AuthorizedPayment[]> {
  const data = await getMP<{ results?: AuthorizedPayment[] }>(
    `/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}`,
  )
  return Array.isArray(data.results) ? data.results : []
}

type Deps = {
  obtenerAuthorizedPayment: typeof obtenerAuthorizedPayment
  buscarAuthorizedPayments: typeof buscarAuthorizedPayments
  obtenerPago: typeof obtenerPago
  registrarPago: typeof registrarPagoSuscripcion
}
const depsReales: Deps = {
  obtenerAuthorizedPayment,
  buscarAuthorizedPayments,
  obtenerPago,
  registrarPago: registrarPagoSuscripcion,
}

async function registrar(db: Db, pago: DatosPagoSuscripcion, deps: Deps) {
  if (!(await deps.registrarPago(db, pago))) {
    throw new ErrorReintentable(`no se pudo registrar el pago ${pago.mp_payment_id}`)
  }
}

export async function procesarAuthorizedPayment(
  db: Db,
  id: string,
  fechaAviso: string | null = null,
  deps: Deps = depsReales,
): Promise<void> {
  // Este tipo de aviso siempre es de una suscripción, así que un 404 es un
  // cobro que MP todavía no terminó de publicar (visto en producción el 30/12).
  const leerCobro = async <T>(leer: () => Promise<T>, que: string): Promise<T | null> => {
    try {
      return await leer()
    } catch (err) {
      if (esTransitorio(err) || statusMP(err) === 404) {
        throw new ErrorReintentable(`no se pudo leer ${que}`, { cause: err })
      }
      console.error(`[webhook suscripcion] no se pudo leer ${que}`, err)
      return null
    }
  }

  const ap = await leerCobro(() => deps.obtenerAuthorizedPayment(id), `authorized_payment ${id}`)
  if (!ap) return

  const idPago = ap.payment?.id
  if (!idPago) {
    // Visto en producción (30/11): MP notifica subscription_authorized_payment
    // antes de que el authorized_payment tenga el payment vinculado todavía.
    // No hay nada confiable para guardar — MP manda otro aviso al vincularlo.
    console.error('[webhook suscripcion] authorized_payment sin payment.id todavia', id, ap.preapproval_id)
    return
  }
  const paymentId = String(idPago)

  const { data: sub, error } = await db
    .from('suscripciones')
    .select('id, terapeuta_id, plan')
    .eq('mp_preapproval_id', ap.preapproval_id)
    .maybeSingle()
  if (error) throw new ErrorReintentable('no se pudo leer la suscripción', { cause: error })

  if (!sub) {
    // El aviso puede llegar antes de que /procesar guarde la fila. Pasada la
    // ventana ya no va a aparecer: se deja de reintentar.
    const detalle = `pago ${paymentId} sin suscripcion asociada (preapproval ${ap.preapproval_id})`
    if (dentroDeVentana(ap.debit_date ?? ap.date_created ?? fechaAviso)) throw new ErrorReintentable(detalle)
    console.error('[webhook suscripcion]', detalle)
    return
  }

  // El Payment completo es la fuente más confiable para monto neto, estado y
  // fecha. El authorized_payment a veces llega con transaction_amount null
  // (causó un 23502 al insertar monto_bruto null en producción el 30/11).
  const pago = await leerCobro(() => deps.obtenerPago(idPago), `payment ${paymentId}`)

  const montoBruto = ap.payment?.transaction_amount ?? pago?.transaction_amount ?? null
  if (montoBruto == null) {
    console.error('[webhook suscripcion] no se pudo determinar monto_bruto, no se guarda', paymentId)
    return
  }

  await registrar(
    db,
    {
      terapeuta_id: sub.terapeuta_id,
      suscripcion_id: sub.id,
      mp_payment_id: paymentId,
      mp_preapproval_id: ap.preapproval_id,
      plan: sub.plan,
      monto_bruto: montoBruto,
      monto_neto: pago?.transaction_details?.net_received_amount ?? null,
      estado: ap.payment?.status ?? pago?.status ?? 'desconocido',
      fecha_pago: pago?.date_approved ?? pago?.date_created ?? new Date().toISOString(),
      raw: ap as unknown as Record<string, unknown>,
    },
    deps,
  )
}

// El objeto Payment no trae de forma confiable a qué preapproval pertenece
// (en un primer cobro llega vacío). El único camino documentado por MP es al
// revés: por cada preapproval buscar sus authorized_payments y matchear el id.
// Se recorre en orden de creación descendente porque el caso típico es el
// primer cobro de una suscripción recién creada.
async function resolverSuscripcionDePago(db: Db, paymentId: string, deps: Deps) {
  const { data: subs, error } = await db
    .from('suscripciones')
    .select('id, terapeuta_id, plan, mp_preapproval_id')
    .not('mp_preapproval_id', 'is', null)
    .order('created_at', { ascending: false })
  if (error) throw new ErrorReintentable('no se pudieron leer las suscripciones', { cause: error })

  let errorTransitorio: unknown = null
  for (const sub of subs ?? []) {
    if (!sub.mp_preapproval_id) continue
    try {
      const cobros = await deps.buscarAuthorizedPayments(sub.mp_preapproval_id)
      if (cobros.some((c) => String(c.payment?.id) === paymentId)) {
        return { sub, preapprovalId: sub.mp_preapproval_id }
      }
    } catch (err) {
      console.error('[webhook suscripcion] error buscando authorized_payment por preapproval', sub.mp_preapproval_id, err)
      if (esTransitorio(err)) errorTransitorio = err
    }
  }

  // Con una búsqueda incompleta no se puede afirmar que el pago sea ajeno.
  if (errorTransitorio) {
    throw new ErrorReintentable(`no se pudo buscar la suscripción del pago ${paymentId}`, { cause: errorTransitorio })
  }
  return null
}

export async function procesarPayment(db: Db, paymentId: string, deps: Deps = depsReales): Promise<void> {
  let pago: DetallePago
  try {
    pago = await deps.obtenerPago(Number(paymentId))
  } catch (err) {
    if (esTransitorio(err)) throw new ErrorReintentable(`no se pudo leer payment ${paymentId}`, { cause: err })
    // Un 404 acá puede ser un cobro de otra cuenta de MP: reintentarlo no
    // terminaría nunca. Si es de una suscripción, lo toman los crons.
    console.error('[webhook suscripcion] no se pudo obtener el payment', paymentId, err)
    return
  }

  const resuelto = await resolverSuscripcionDePago(db, paymentId, deps)
  if (!resuelto) {
    // Puede ser un cobro ajeno a Klia o el primer cobro de una suscripción que
    // todavía no se guardó (lo toma el cron conciliar-pagos-recientes). Se
    // loguean solo datos del cobro, nunca de la tarjeta ni del pagador.
    console.log('[webhook suscripcion] payment sin suscripcion resuelta (ajeno o todavía no guardada)', paymentId, {
      status: pago.status,
      status_detail: pago.status_detail,
      monto: pago.transaction_amount,
    })
    return
  }

  await registrar(
    db,
    {
      terapeuta_id: resuelto.sub.terapeuta_id,
      suscripcion_id: resuelto.sub.id,
      mp_payment_id: paymentId,
      mp_preapproval_id: resuelto.preapprovalId,
      plan: resuelto.sub.plan,
      monto_bruto: pago.transaction_amount ?? 0,
      monto_neto: pago.transaction_details?.net_received_amount ?? null,
      estado: pago.status ?? 'desconocido',
      fecha_pago: pago.date_approved ?? pago.date_created ?? new Date().toISOString(),
      raw: pago as unknown as Record<string, unknown>,
    },
    deps,
  )
}
