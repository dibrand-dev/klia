// Registro de un pago de suscripción — compartido entre el webhook de MP
// (en tiempo real) y el cron de conciliación (por polling de
// authorized_payments). Una sola implementación: evita que ambos caminos
// terminen divergiendo en qué actualizan tras un pago aprobado.

import { preApproval } from '@/lib/mercadopago'
import { avisarDatosFacturacion } from '@/lib/facturacion/aviso'
import { evaluarMora } from '@/lib/suscripcion/mora'
import type { RespuestaMP } from '@/lib/suscripcion/acceso'
import type { serviceClient } from '@/lib/supabase/service'

type Db = ReturnType<typeof serviceClient>

export type DatosPagoSuscripcion = {
  terapeuta_id: string
  suscripcion_id: string
  mp_payment_id: string
  mp_preapproval_id: string
  plan: string | null
  monto_bruto: number
  monto_neto: number | null
  estado: string
  fecha_pago: string
  raw: Record<string, unknown>
}

// Upsert idempotente por mp_payment_id — nunca lanza (ni el webhook ni la
// conciliación deben romperse porque pagos_suscripcion no pudo escribir).
// Devuelve false si no se guardó.
export async function guardarPagoSuscripcion(db: Db, pago: DatosPagoSuscripcion): Promise<boolean> {
  const { error } = await db.from('pagos_suscripcion').upsert(pago, { onConflict: 'mp_payment_id' })
  if (error) {
    console.error('[pagos_suscripcion] error al guardar pago', pago.mp_payment_id, error)
  }
  return !error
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

// Al aprobarse un pago, MP ya adelantó next_payment_date en la preapproval
// — no viene en el Payment ni en el authorized_payment, hay que releerlo de
// la preapproval y propagarlo. Sin esto, suscripcion_fin queda clavado en
// la fecha del primer pago y nunca avanza en las renovaciones.
//
// Si la suscripción está en mora (mora_desde no es null) no se avanza nada
// — no tiene sentido extender la validez de algo que puede terminar
// suspendido por el mismo cobro que falló, y evaluarMora ya la limpia en
// cuanto un pago nuevo la saca de mora.
//
// profiles solo se actualiza desde la suscripción authorized: el cron pasa
// todos los días también por las canceladas, y pisaría con una fecha vieja la
// de la suscripción vigente o la que se haya cargado a mano desde OPS.
export async function avanzarSuscripcionFin(db: Db, terapeutaId: string, suscripcionId: string, preapprovalId: string): Promise<void> {
  try {
    const { data: sub } = await db.from('suscripciones').select('mora_desde, estado').eq('id', suscripcionId).maybeSingle()
    if (sub?.mora_desde != null) return

    const detail = await preApproval.get({ id: preapprovalId })
    const nextPaymentDate = detail.next_payment_date ?? null
    if (!nextPaymentDate) return

    await db.from('suscripciones').update({ suscripcion_fin: nextPaymentDate, updated_at: new Date().toISOString() }).eq('id', suscripcionId)
    if (sub?.estado !== 'authorized') return
    await db.from('profiles').update({ suscripcion_fin: nextPaymentDate }).eq('id', terapeutaId)
  } catch (err) {
    console.error('[pagos_suscripcion] error avanzando suscripcion_fin', preapprovalId, err)
  }
}

// Flujo completo que dispara un pago: guardar en pagos_suscripcion,
// reevaluar mora (un rejected/cancelled puede recién meter a la suscripción
// en mora; un approved puede recién sacarla) y, si quedó approved, avanzar
// suscripcion_fin y avisar de datos de facturación faltantes (todo ya es
// idempotente puertas adentro, así que llamar esto de nuevo para un pago ya
// conciliado no duplica nada). Devuelve false si el pago no se guardó.
export async function registrarPagoSuscripcion(
  db: Db,
  pago: DatosPagoSuscripcion,
  opciones: { evaluarMora: boolean } = { evaluarMora: true },
): Promise<boolean> {
  const guardado = await guardarPagoSuscripcion(db, pago)
  if (opciones.evaluarMora) await evaluarMora(db, pago.suscripcion_id)
  if (pago.estado !== 'approved') return guardado

  await avanzarSuscripcionFin(db, pago.terapeuta_id, pago.suscripcion_id, pago.mp_preapproval_id)

  try {
    await avisarDatosFacturacion(db, pago.terapeuta_id)
  } catch (err) {
    console.error('[pagos_suscripcion] error en aviso de datos de facturación', pago.terapeuta_id, err)
  }
  return guardado
}
