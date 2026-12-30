import { NextRequest, NextResponse } from 'next/server'
import { verificarCron } from '@/lib/cron-auth'
import { serviceClient } from '@/lib/supabase/service'
import { consultarFechaMP } from '@/lib/suscripcion/mp'
import { avanzarSuscripcionFin } from '@/lib/suscripcion/pagos'
import { conciliarSuscripcion } from '@/lib/suscripcion/conciliacion'
import { evaluarMora } from '@/lib/suscripcion/mora'
import { cortarVencidas } from '@/lib/suscripcion/cancelacion'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// El webhook "payment" puede llegar antes de que MP termine de vincular el
// pago a la preapproval del lado de ellos — este cron concilia por polling
// directo contra authorized_payments, la fuente de verdad real, para que
// ningún pago quede afuera de pagos_suscripcion por una carrera de ese tipo.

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

    const r = await conciliarSuscripcion(
      db,
      { ...sub, mp_preapproval_id: sub.mp_preapproval_id },
      { evaluarMora: true },
    )
    pagosConciliados += r.pagosConciliados
    pagosSaltados += r.pagosSaltados
    errores += r.errores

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
