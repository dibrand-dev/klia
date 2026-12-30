import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'crypto'
import { preApproval } from '@/lib/mercadopago'
import { enviarEmail } from '@/lib/brevo'
import { emailPagoFallido } from '@/lib/email-templates'
import { serviceClient } from '@/lib/supabase/service'
import { procesarAuthorizedPayment, procesarPayment } from '@/lib/suscripcion/webhook-pagos'
import { aplicarCancelacion, prepararCancelacion } from '@/lib/suscripcion/cancelacion'
import { resolverPrimerCobroFallido, restaurarCuenta } from '@/lib/suscripcion/primer-cobro'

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

// Pausada por MP después de rechazar el primer cobro: misma regla que un
// rechazo. 'no_aplica' sigue por el camino común de una pausa.
async function resolverPausadaSinCobro(db: ReturnType<typeof serviceClient>, preapprovalId: string) {
  const { data: sub, error } = await db
    .from('suscripciones')
    .select('id')
    .eq('mp_preapproval_id', preapprovalId)
    .is('suscripcion_inicio', null)
    .maybeSingle()
  if (error) return 'reintentar'
  return sub ? resolverPrimerCobroFallido(db, sub.id) : 'no_aplica'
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
      // Una cancelada no vuelve a authorized en MP: si acá ya lo está, este
      // aviso llegó tarde.
      const { data: sub } = await db
        .from('suscripciones')
        .update({
          estado: 'authorized',
          suscripcion_fin: detail.next_payment_date ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('mp_preapproval_id', preapprovalId)
        .neq('estado', 'cancelled')
        .select('terapeuta_id, plan, suscripcion_inicio')
        .maybeSingle()

      // "authorized" no dice si se cobró. Sin ningún cobro aprobado, la cuenta
      // la activa el primer pago (primer-cobro.ts), no este aviso.
      if (sub?.suscripcion_inicio) {
        await db
          .from('profiles')
          .update({
            estado_cuenta: 'activa',
            plan: sub.plan as 'esencial' | 'profesional' | 'premium',
            suscripcion_fin: detail.next_payment_date ?? null,
          })
          .eq('id', sub.terapeuta_id)
      }
    } else if (status === 'paused') {
      const sinCobro = await resolverPausadaSinCobro(db, preapprovalId)
      if (sinCobro === 'reintentar') {
        return NextResponse.json({ error: 'No se pudo resolver el primer cobro' }, { status: 500 })
      }
      if (sinCobro === 'resuelto') return NextResponse.json({ ok: true })

      await db
        .from('suscripciones')
        .update({ estado: 'paused', updated_at: new Date().toISOString() })
        .eq('mp_preapproval_id', preapprovalId)
        .neq('estado', 'cancelled')

      const { data: sub } = await db
        .from('suscripciones')
        .select('id, terapeuta_id, plan, estado, suscripcion_inicio')
        .eq('mp_preapproval_id', preapprovalId)
        .single()

      if (sub?.estado === 'paused' && !sub.suscripcion_inicio) {
        await restaurarCuenta(db, sub)
      } else if (sub?.estado === 'paused' && !(await tieneOtraSuscripcionAuthorized(db, sub.terapeuta_id, sub.id))) {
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
        try {
          const plan = await prepararCancelacion(db, sub.id, async () => ({
            ok: true,
            fecha: detail.next_payment_date ?? null,
          }))
          if (plan) await aplicarCancelacion(db, plan)
        } catch (err) {
          console.error('[webhook suscripcion] cancelación no aplicada, MP va a reintentar', preapprovalId, err)
          return NextResponse.json({ error: 'No se pudo aplicar la cancelación' }, { status: 500 })
        }
      }
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[webhook suscripcion] error procesando la notificación', err)
    return NextResponse.json({ ok: true })
  }
}
