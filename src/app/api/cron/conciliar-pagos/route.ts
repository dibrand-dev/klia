import { NextRequest, NextResponse } from 'next/server'
import { Payment } from 'mercadopago'
import { verificarCron } from '@/lib/cron-auth'
import { serviceClient } from '@/lib/supabase/service'
import { mpClient, mpAccessToken } from '@/lib/mercadopago'
import { registrarPagoSuscripcion, avanzarSuscripcionFin, consultarFechaMP } from '@/lib/suscripcion/pagos'
import { evaluarMora } from '@/lib/suscripcion/mora'
import { cortarVencidas } from '@/lib/suscripcion/cancelacion'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// El webhook "payment" puede llegar antes de que MP termine de vincular el
// pago a la preapproval del lado de ellos — este cron concilia por polling
// directo contra authorized_payments, la fuente de verdad real, para que
// ningún pago quede afuera de pagos_suscripcion por una carrera de ese tipo.

type AuthorizedPaymentSearchItem = {
  id: number
  preapproval_id: string
  payment?: { id?: number; status: string; transaction_amount: number }
}

// Sin &limit (ver fix en el webhook: MP responde 400 "Invalid value for
// limit" en este endpoint) — se pagina por offset, avanzando por la
// cantidad real de resultados devueltos en cada página, hasta que vuelve
// una página vacía o se alcanza paging.total si MP lo informa.
async function buscarTodosLosAuthorizedPayments(preapprovalId: string): Promise<AuthorizedPaymentSearchItem[]> {
  const resultado: AuthorizedPaymentSearchItem[] = []
  let offset = 0

  while (true) {
    const res = await fetch(
      `https://api.mercadopago.com/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}&offset=${offset}`,
      { headers: { Authorization: `Bearer ${mpAccessToken}` } },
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

export async function GET(req: NextRequest) {
  if (!verificarCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const db = serviceClient()

  const { data: subs, error: errSubs } = await db
    .from('suscripciones')
    .select('id, terapeuta_id, plan, estado, mp_preapproval_id')
    .not('mp_preapproval_id', 'is', null)

  if (errSubs) {
    console.error('[cron/conciliar-pagos] no se pudo leer suscripciones')
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }

  let suscripcionesProcesadas = 0
  let pagosConciliados = 0
  let pagosSaltados = 0
  let errores = 0

  // Una suscripción que falla (ej. authorized_payments/search cayó para esa
  // preapproval puntual) nunca corta el resto de la corrida.
  for (const sub of subs ?? []) {
    if (!sub.mp_preapproval_id) continue
    suscripcionesProcesadas++

    try {
      const authorizedPayments = await buscarTodosLosAuthorizedPayments(sub.mp_preapproval_id)

      for (const ap of authorizedPayments) {
        const paymentId = ap.payment?.id
        if (!paymentId) {
          // Un authorized_payment puede existir sin pago asociado todavía
          // (cobro programado a futuro que aún no se intentó) — nada que
          // conciliar, y referenciar ap.payment.id para loguear el error
          // rompería igual si lo hiciéramos en el catch de abajo.
          console.error('[cron/conciliar-pagos] authorized_payment sin payment.id, se salta', ap.id)
          pagosSaltados++
          continue
        }

        try {
          const paymentDetail = await new Payment(mpClient).get({ id: paymentId })

          await registrarPagoSuscripcion(db, {
            terapeuta_id: sub.terapeuta_id,
            suscripcion_id: sub.id,
            mp_payment_id: String(paymentId),
            mp_preapproval_id: sub.mp_preapproval_id,
            plan: sub.plan,
            monto_bruto: paymentDetail.transaction_amount ?? 0,
            monto_neto: paymentDetail.transaction_details?.net_received_amount ?? null,
            estado: paymentDetail.status ?? 'desconocido',
            fecha_pago: paymentDetail.date_approved ?? paymentDetail.date_created ?? new Date().toISOString(),
            raw: paymentDetail as unknown as Record<string, unknown>,
          })
          pagosConciliados++
        } catch (err) {
          console.error('[cron/conciliar-pagos] error conciliando un payment', paymentId, err)
          errores++
        }
      }
    } catch (err) {
      console.error('[cron/conciliar-pagos] error conciliando suscripcion', sub.id, err)
      errores++
    }

    // evaluarMora corre siempre para las suscripciones authorized, incluso
    // si la consulta a MP de arriba falló entera — es la única forma de que
    // el reloj de gracia siga avanzando día a día cuando no hay pagos
    // nuevos que lo disparen (el usuario con la tarjeta rota no genera
    // nuevos authorized_payments hasta que la actualiza).
    if (sub.estado === 'authorized') {
      await evaluarMora(db, sub.id)
    }

    // Independiente de si esta corrida encontró pagos nuevos: next_payment_date
    // puede haber cambiado del lado de MP sin que medie un pago (ej. ajuste
    // administrativo), y una corrida anterior pudo haber fallado a mitad de
    // camino dejando suscripcion_fin desactualizado.
    if (sub.estado === 'authorized') {
      await avanzarSuscripcionFin(db, sub.terapeuta_id, sub.id, sub.mp_preapproval_id)
    }
  }

  // Al final, con los pagos ya conciliados y las fechas al día.
  let accesosCortados = 0
  try {
    accesosCortados = await cortarVencidas(db, consultarFechaMP)
  } catch (err) {
    console.error('[cron/conciliar-pagos] error revisando accesos vencidos', err)
    errores++
  }

  return NextResponse.json({ suscripcionesProcesadas, pagosConciliados, pagosSaltados, accesosCortados, errores })
}
