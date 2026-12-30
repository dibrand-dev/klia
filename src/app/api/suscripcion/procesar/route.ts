import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { MercadoPagoConfig, PreApproval } from 'mercadopago'
import { mpClient, mpAccessToken, getPlanInfo, type PlanKlia, type Modalidad } from '@/lib/mercadopago'
import {
  seleccionarPreapprovalUnivoca,
  type PreapprovalEncontrada,
  type PreapprovalSearchResult,
} from '@/lib/suscripcion/reconciliar-preapproval'
import { aplicarContratacion } from '@/lib/suscripcion/primer-cobro'
import type { Database } from '@/types/database'

// MP puede tardar en responder un PreApproval.create más de lo que aguanta el
// timeout global de mpClient (5s, pensado para GET/update) — ver nota en el
// POST de más abajo. maxDuration generoso para cubrir timeout (25s) + las
// escrituras en Supabase y el email que siguen.
export const maxDuration = 60

function serviceClient() {
  return createServiceClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// Se llama solo cuando PreApproval.create no tuvo respuesta de MP (timeout o
// error de red — ver más abajo). Busca por external_reference (id del
// profesional) para determinar si el cobro se concretó igual del lado de MP.
// El SDK no tipa `external_reference` como filtro de /preapproval/search (ni
// tiene un cliente dedicado, mismo caso que authorized_payments en el
// webhook) — se usa fetch crudo.
async function buscarPreapprovalCreadaSinRespuesta(
  userId: string,
  monto: number,
): Promise<PreapprovalEncontrada | null> {
  let data: { results?: PreapprovalSearchResult[] }
  try {
    const res = await fetch(
      `https://api.mercadopago.com/preapproval/search?external_reference=${encodeURIComponent(userId)}`,
      { headers: { Authorization: `Bearer ${mpAccessToken}` } },
    )
    if (!res.ok) {
      console.error('[procesar] preapproval/search respondió', res.status, await res.text().catch(() => ''))
      return null
    }
    data = await res.json()
  } catch (err) {
    console.error('[procesar] preapproval/search falló', err)
    return null
  }

  return seleccionarPreapprovalUnivoca(data.results ?? [], monto, userId)
}

export async function POST(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const body = await req.json()
  const { plan, modalidad, ...formData } = body as {
    plan: PlanKlia
    modalidad: Modalidad
    token?: string
    payment_method_id?: string
    issuer_id?: string | number
    installments?: number
    payer?: {
      email?: string
      identification?: { type: string; number: string }
    }
    [key: string]: unknown
  }

  const planInfo = await getPlanInfo(supabase, plan, user.id)
  if (!planInfo) {
    return NextResponse.json({ error: 'Plan inválido' }, { status: 400 })
  }
  const monto = modalidad === 'mensual' ? planInfo.precio_mensual : planInfo.precio_anual_mensual
  if (monto == null) {
    return NextResponse.json({ error: 'Modalidad no disponible para este plan' }, { status: 400 })
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.klia.com.ar'

  const preApprovalClient = new PreApproval(mpClient)

  // Instancia propia, no la de mpClient (timeout 5s / 2 reintentos por
  // defecto): esta llamada crea el cobro con un card_token_id de un solo uso,
  // así que un reintento automático del SDK ante un timeout reenvía el mismo
  // token ya consumido por el primer intento y MP responde "Card token was
  // used" — confirmado en el restClient del SDK (retryWithExponentialBackoff
  // solo frena si `error.status < 500`, y un timeout de node-fetch no trae
  // `status`, así que sí reintenta). Con retries:0 el único intento se deja
  // correr hasta 25s en vez de cortar a los 5s con reintento.
  const preApprovalCreateClient = new PreApproval(
    new MercadoPagoConfig({
      accessToken: mpAccessToken,
      // `retries` no está en el tipo `Options` que declara el paquete, pero
      // el runtime sí lo lee y lo respeta (confirmado directo en
      // node_modules/mercadopago/dist/utils/restClient/index.js) — se
      // castea para no pelear con un .d.ts que quedó corto.
      options: { timeout: 25000, retries: 0 } as ConstructorParameters<typeof MercadoPagoConfig>[0]['options'],
    }),
  )

  let sub: PreapprovalEncontrada | undefined
  let sinRespuestaDeMP = false
  try {
    sub = await preApprovalCreateClient.create({
      body: {
        reason: `${planInfo.nombre} — ${modalidad === 'mensual' ? 'Mensual' : 'Anual'}`,
        payer_email: (formData.payer as { email?: string } | undefined)?.email ?? user.email!,
        card_token_id: formData.token as string | undefined,
        external_reference: user.id,
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: monto,
          currency_id: 'ARS',
        },
        back_url: `${appUrl}/suscripcion/resultado`,
        status: 'authorized',
      },
    })
  } catch (err) {
    console.error('[procesar] PreApproval.create falló:', err)

    // Si MP respondió (incluso con un error) el body viene con `status`
    // (ver RestClient: `throw await response.json()`). Sin `status` no hubo
    // respuesta — timeout o corte de red — y no sabemos si MP llegó a crear
    // la suscripción del otro lado. Un `status` >= 500 sí es una respuesta,
    // pero es un error del propio MP: tampoco sabemos si alcanzó a procesar
    // el alta antes de fallar, así que se trata igual que "sin respuesta".
    // Solo un 4xx (ej. "Card token was used") es un rechazo real que no
    // necesita confirmarse buscando.
    const statusMP = typeof (err as Record<string, unknown> | null)?.status === 'number'
      ? ((err as Record<string, unknown>).status as number)
      : undefined
    sinRespuestaDeMP = statusMP === undefined || statusMP >= 500

    if (sinRespuestaDeMP) {
      sub = (await buscarPreapprovalCreadaSinRespuesta(user.id, monto)) ?? undefined
    }

    if (!sub) {
      return NextResponse.json(
        {
          error: sinRespuestaDeMP
            ? 'No pudimos confirmar el pago. No vuelvas a intentar: revisá tu resumen o escribinos a hola@klia.com.ar.'
            : 'No pudimos procesar el pago. Verificá los datos de la tarjeta e intentá de nuevo.',
        },
        { status: 422 },
      )
    }
  }

  if (sub.status !== 'authorized') {
    console.error('[procesar] PreApproval creado pero no autorizado:', sub.status, sub.id)
    return NextResponse.json(
      { error: `El pago no pudo autorizarse (estado: ${sub.status}).` },
      { status: 422 },
    )
  }

  const db = serviceClient()

  const { data: nuevaSuscripcion } = await db
    .from('suscripciones')
    .insert({
      terapeuta_id: user.id,
      plan,
      modalidad,
      mp_preapproval_id: sub.id,
      estado: 'authorized',
      monto,
      // suscripcion_inicio lo carga el primer pago aprobado (primer-cobro.ts).
    })
    .select('id')
    .single()

  // Si el usuario ya tenía otra suscripción authorized (cambio de plan: esta
  // es la nueva reemplazándola), cancelarla en MP y en la base — sin esto
  // quedarían dos preapprovals activas cobrándole en paralelo.
  const { data: anteriores } = await db
    .from('suscripciones')
    .select('id, mp_preapproval_id')
    .eq('terapeuta_id', user.id)
    .eq('estado', 'authorized')
    .neq('id', nuevaSuscripcion?.id ?? '')

  for (const anterior of anteriores ?? []) {
    if (!anterior.mp_preapproval_id) continue
    try {
      await preApprovalClient.update({ id: anterior.mp_preapproval_id, body: { status: 'cancelled' } })
      await db
        .from('suscripciones')
        .update({ estado: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', anterior.id)
    } catch (err) {
      console.error('[procesar] no se pudo cancelar la suscripcion anterior en MP, queda authorized para revisar a mano', anterior.mp_preapproval_id, err)
    }
  }

  try {
    if (!nuevaSuscripcion) throw new Error('la suscripción no se guardó')
    const { data: perfil, error } = await db
      .from('profiles')
      .select('id, nombre, email, estado_cuenta, plan, trial_fin')
      .eq('id', user.id)
      .single()
    if (error) throw error

    if ((await aplicarContratacion(db, perfil, { id: nuevaSuscripcion.id, plan })) === 'rechazada') {
      return NextResponse.json(
        { error: 'No pudimos hacer el primer cobro. Probá de nuevo con otra tarjeta.' },
        { status: 422 },
      )
    }
  } catch (err) {
    // Ya está creada en MP: el primer pago aprobado activa la cuenta igual.
    console.error('[procesar] suscripción creada pero no se pudo actualizar la cuenta', sub.id, err)
  }

  return NextResponse.json({ ok: true, status: sub.status })
}
