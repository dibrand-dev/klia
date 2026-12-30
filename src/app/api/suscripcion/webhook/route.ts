import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'crypto'
import { preApproval } from '@/lib/mercadopago'
import { enviarEmail } from '@/lib/brevo'
import { emailPagoExitoso, emailPagoFallido } from '@/lib/email-templates'
import { serviceClient } from '@/lib/supabase/service'
import { procesarAuthorizedPayment, procesarPayment } from '@/lib/suscripcion/webhook-pagos'
import { aplicarCancelacion, prepararCancelacion } from '@/lib/suscripcion/cancelacion'

function verificarFirmaMP(req: NextRequest, dataId: string): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET
  if (!secret) return true

  const xSignature = req.headers.get('x-signature')
  const xRequestId = req.headers.get('x-request-id')

  // El simulador del panel de MP no envía x-signature — dejamos pasar
  if (!xSignature || !xRequestId) return true

  // MP envía: ts=<timestamp>,v1=<hash>
  const parts = Object.fromEntries(xSignature.split(',').map((p) => p.split('=')))
  const ts = parts['ts']
  const v1 = parts['v1']
  if (!ts || !v1) return false

  // id = data.id del body, no el x-request-id
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`
  const expected = createHmac('sha256', secret).update(manifest).digest('hex')

  return expected === v1
}

async function obtenerProfile(db: ReturnType<typeof serviceClient>, terapeutaId: string) {
  const { data } = await db
    .from('profiles')
    .select('nombre, email')
    .eq('id', terapeutaId)
    .single()
  return data
}

// Al pausar/cancelar una preapproval vieja (ej. el cancel-en-MP que hace
// procesar/route.ts al cambiar de plan) la cuenta real sigue activa por la
// suscripción nueva — este webhook, que llega async y puede tardar, no debe
// pisarla ni avisarle al usuario de un "problema de pago" que no existe.
async function tieneOtraSuscripcionAuthorized(
  db: ReturnType<typeof serviceClient>,
  terapeutaId: string,
  suscripcionIdExcluir: string,
): Promise<boolean> {
  const { data } = await db
    .from('suscripciones')
    .select('id')
    .eq('terapeuta_id', terapeutaId)
    .eq('estado', 'authorized')
    .neq('id', suscripcionIdExcluir)
    .limit(1)
  return (data?.length ?? 0) > 0
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text()
    const body = JSON.parse(rawBody)
    const dataId: string = body.data?.id ?? ''

    if (!verificarFirmaMP(req, dataId)) {
      return NextResponse.json({ error: 'Firma inválida' }, { status: 401 })
    }

    if ((body.type === 'subscription_authorized_payment' || body.type === 'payment') && dataId) {
      try {
        if (body.type === 'payment') {
          await procesarPayment(serviceClient(), dataId)
        } else {
          await procesarAuthorizedPayment(serviceClient(), dataId, body.date ?? body.date_created ?? null)
        }
      } catch (err) {
        // Sin un 200 o 201, MP reintenta el aviso cada 15 minutos.
        console.error('[webhook suscripcion] cobro no registrado, MP va a reintentar', body.type, dataId, err)
        return NextResponse.json({ error: 'No se pudo registrar el pago' }, { status: 500 })
      }
      return NextResponse.json({ ok: true })
    }

    if (body.type !== 'subscription_preapproval') {
      console.log('[webhook suscripcion] notificacion no manejada:', body.type, dataId)
      return NextResponse.json({ ok: true })
    }

    const preapprovalId: string = body.data?.id
    if (!preapprovalId) return NextResponse.json({ ok: true })

    const detail = await preApproval.get({ id: preapprovalId })
    const status = detail.status

    const db = serviceClient()

    if (status === 'authorized') {
      await db
        .from('suscripciones')
        .update({
          estado: 'authorized',
          suscripcion_inicio: new Date().toISOString(),
          suscripcion_fin: detail.next_payment_date ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('mp_preapproval_id', preapprovalId)

      const { data: sub } = await db
        .from('suscripciones')
        .select('terapeuta_id, plan, modalidad, monto')
        .eq('mp_preapproval_id', preapprovalId)
        .single()

      if (sub) {
        await db
          .from('profiles')
          .update({
            estado_cuenta: 'activa',
            plan: sub.plan as 'esencial' | 'profesional' | 'premium',
            suscripcion_inicio: new Date().toISOString(),
            suscripcion_fin: detail.next_payment_date ?? null,
          })
          .eq('id', sub.terapeuta_id)

        const profile = await obtenerProfile(db, sub.terapeuta_id)
        if (profile?.email) {
          const proximoCobro = detail.next_payment_date
            ? new Date(detail.next_payment_date).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
            : 'a confirmar'
          enviarEmail({
            destinatario: profile.email,
            nombreDestinatario: profile.nombre ?? profile.email,
            asunto: '¡Pago recibido! Tu suscripción a Klia está activa',
            htmlContent: emailPagoExitoso(
              profile.nombre ?? profile.email,
              sub.plan ?? 'Premium',
              sub.modalidad ?? 'Mensual',
              sub.monto ?? 0,
              proximoCobro,
            ),
          }).catch(() => {})
        }
      }
    } else if (status === 'paused') {
      await db
        .from('suscripciones')
        .update({ estado: 'paused', updated_at: new Date().toISOString() })
        .eq('mp_preapproval_id', preapprovalId)

      const { data: sub } = await db
        .from('suscripciones')
        .select('id, terapeuta_id, plan')
        .eq('mp_preapproval_id', preapprovalId)
        .single()

      if (sub && !(await tieneOtraSuscripcionAuthorized(db, sub.terapeuta_id, sub.id))) {
        await db
          .from('profiles')
          .update({ estado_cuenta: 'bloqueada' })
          .eq('id', sub.terapeuta_id)

        const profile = await obtenerProfile(db, sub.terapeuta_id)
        if (profile?.email) {
          enviarEmail({
            destinatario: profile.email,
            nombreDestinatario: profile.nombre ?? profile.email,
            asunto: 'Problema con tu pago en Klia',
            htmlContent: emailPagoFallido(profile.nombre ?? profile.email, sub.plan ?? 'Premium'),
          }).catch(() => {})
        }
      }
    } else if (status === 'cancelled') {
      const { data: sub } = await db
        .from('suscripciones')
        .select('id')
        .eq('mp_preapproval_id', preapprovalId)
        .maybeSingle()

      if (sub) {
        const plan = await prepararCancelacion(db, sub.id, async () => ({
          ok: true,
          fecha: detail.next_payment_date ?? null,
        }))
        if (plan) await aplicarCancelacion(db, plan)
      }
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[webhook suscripcion] error procesando la notificación', err)
    return NextResponse.json({ ok: true })
  }
}
