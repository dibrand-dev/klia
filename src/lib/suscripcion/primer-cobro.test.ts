// Corre con: npx tsx --test src/lib/suscripcion/primer-cobro.test.ts
// Usa las rutas reales (webhook y los dos crons) contra una base, un Mercado
// Pago y un Brevo simulados en memoria: no toca servicios reales.
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { BrevoClient } from '@getbrevo/brevo'
import { Payment } from 'mercadopago'
import { preApproval } from '@/lib/mercadopago'
import { serviceClient } from '@/lib/supabase/service'
import { POST } from '@/app/api/suscripcion/webhook/route'
import { GET as cronDiario } from '@/app/api/cron/conciliar-pagos/route'
import { GET as cronRecientes } from '@/app/api/cron/conciliar-pagos-recientes/route'
import { GET as cronTrials } from '@/app/api/cron/bloquear-trials/route'
import { formatFechaAcceso } from './acceso'
import { aplicarCancelacion, cortarSiVencio, prepararCancelacion } from './cancelacion'
import { consultarFechaMP } from './mp'
import { activarSiEsperaCobro, aplicarContratacion, cambiaAlContratar, restaurarCuenta } from './primer-cobro'

type Row = Record<string, unknown>
const dias = (n: number) => new Date(Date.now() + n * 86400000).toISOString()

let tablas: Record<string, Row[]>
let emails: Array<{ para: string; asunto: string; html: string }>
// Mercado Pago: estado de la suscripción y de cada pago.
let mp: { status: string; proximo: string | null; pagos: Array<{ id: number; status: string }>; cae: 'nada' | 'leer' | 'cancelar'; cancelaciones: number }
let tablaCaida: string | null
let brevoCaido: boolean

// ── Simuladores ─────────────────────────────────────────────────────────────

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function cumple(fila: Row, col: string, cond: string): boolean {
  if (cond.startsWith('not.')) return !cumple(fila, col, cond.slice(4))
  const i = cond.indexOf('.')
  const [op, val] = [cond.slice(0, i), cond.slice(i + 1)]
  const v = fila[col] ?? null
  if (op === 'is') return String(v) === val
  if (v === null) return false
  if (op === 'eq') return String(v) === val
  if (op === 'neq') return String(v) !== val
  if (op === 'in') return val.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(v))
  if (op === 'gt') return String(v) > val
  if (op === 'gte') return String(v) >= val
  if (op === 'lt') return String(v) < val
  if (op === 'lte') return String(v) <= val
  throw new Error(`operador no simulado: ${op}`)
}

function postgrest(url: URL, init: RequestInit): Response {
  const tabla = url.pathname.split('/').pop()!
  const metodo = init.method ?? 'GET'
  if (tablaCaida === `${metodo} ${tabla}`) return json({ message: 'sin conexión' }, 500)
  const filas = (tablas[tabla] ??= [])
  if (metodo === 'POST') {
    const nueva = JSON.parse(String(init.body)) as Row
    const clave = url.searchParams.get('on_conflict')
    const previa = clave ? filas.find((f) => f[clave] === nueva[clave]) : undefined
    if (previa) Object.assign(previa, nueva)
    else filas.push(nueva)
    return new Response(null, { status: 201 })
  }
  let r = filas
  for (const [col, cond] of Array.from(url.searchParams)) {
    if (!['select', 'order', 'limit', 'columns'].includes(col)) r = r.filter((f) => cumple(f, col, cond))
  }
  if (metodo === 'PATCH') for (const f of r) Object.assign(f, JSON.parse(String(init.body)))
  const orden = url.searchParams.get('order')?.split('.')
  if (orden) r = [...r].sort((a, b) => String(a[orden[0]]).localeCompare(String(b[orden[0]])) * (orden[1] === 'desc' ? -1 : 1))
  if (url.searchParams.has('limit')) r = r.slice(0, Number(url.searchParams.get('limit')))
  if (new Headers(init.headers).get('accept')?.includes('pgrst.object')) {
    return r.length === 1 ? json(r[0]) : json({ code: 'PGRST116', details: `The result contains ${r.length} rows`, message: 'x', hint: null }, 406)
  }
  return json(r)
}

const brevo = Object.getPrototypeOf(new BrevoClient({ apiKey: 'k' }).transactionalEmails)
const real = { enviar: brevo.sendTransacEmail, fetch: globalThis.fetch, env: { ...process.env }, get: preApproval.get, update: preApproval.update, pago: Payment.prototype.get, error: console.error, log: console.log }

beforeEach(() => {
  tablas = { suscripciones: [], profiles: [], pagos_suscripcion: [], configuracion_global: [{ id: 1, dias_gracia_pago: 7 }] }
  emails = []
  mp = { status: 'authorized', proximo: dias(30), pagos: [], cae: 'nada', cancelaciones: 0 }
  tablaCaida = null
  brevoCaido = false
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k', CRON_SECRET: 'secreto' })
  delete process.env.MP_WEBHOOK_SECRET
  console.error = () => {}
  console.log = () => {}

  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input))
    if (url.host === 'db.example.com') return postgrest(url, init)
    if (url.host === 'api.mercadopago.com') {
      if (mp.cae === 'leer') return json({}, 500)
      const cobros = mp.pagos.map((p) => ({ id: p.id + 1000, preapproval_id: 'pre1', payment: { id: p.id, status: p.status, transaction_amount: 100 } }))
      if (url.pathname.endsWith('/search')) {
        const propios = url.searchParams.get('preapproval_id') === 'pre1' && !Number(url.searchParams.get('offset')) ? cobros : []
        return json({ results: propios })
      }
      return json(cobros.find((c) => url.pathname.endsWith(`/${c.id}`)) ?? {}, 200)
    }
    throw new Error(`pedido no simulado: ${url}`)
  }) as typeof fetch
  brevo.sendTransacEmail = async (b: { to: Array<{ email: string }>; subject: string; htmlContent: string }) => {
    if (brevoCaido) throw new Error('Brevo caído')
    emails.push({ para: b.to[0].email, asunto: b.subject, html: b.htmlContent })
    return { messageId: 'm' }
  }
  preApproval.get = (async () => {
    if (mp.cae === 'leer') throw new Error('timeout')
    return { status: mp.status, next_payment_date: mp.proximo }
  }) as never
  preApproval.update = (async () => {
    if (mp.cae !== 'nada') throw { status: 500 }
    if (mp.status === 'cancelled') throw { status: 400 }
    mp.cancelaciones++
    mp.status = 'cancelled'
    return {}
  }) as never
  Payment.prototype.get = (async ({ id }: { id: number }) => {
    const p = mp.pagos.find((x) => x.id === Number(id))
    if (!p) throw { status: 404 }
    return { status: p.status, transaction_amount: 100, date_created: dias(0), date_approved: p.status === 'approved' ? dias(0) : null }
  }) as never
})
afterEach(() => {
  globalThis.fetch = real.fetch
  brevo.sendTransacEmail = real.enviar
  process.env = { ...real.env }
  preApproval.get = real.get
  preApproval.update = real.update
  Payment.prototype.get = real.pago
  console.error = real.error
  console.log = real.log
})

// ── Escenario: cuenta que acaba de contratar "profesional" ──────────────────

function cuenta(perfil: Row = {}, sub: Row = {}, otras: Row[] = []) {
  const p: Row = { id: 't1', nombre: 'Ana', email: 'ana@example.com', cuit: '1', estado_cuenta: 'activa', plan: 'profesional', trial_fin: dias(-30), suscripcion_fin: null, es_cuenta_prueba: false, facturacion_aviso_enviado_at: null, ...perfil }
  const s: Row = { id: 's1', terapeuta_id: 't1', plan: 'profesional', modalidad: 'mensual', monto: 100, estado: 'authorized', mp_preapproval_id: 'pre1', suscripcion_inicio: null, suscripcion_fin: null, mora_desde: null, created_at: new Date(Date.now() - 3600000).toISOString(), updated_at: dias(0), ...sub }
  tablas.profiles.push(p)
  tablas.suscripciones.push(s, ...otras)
  return { p, s }
}
const anterior = (extra: Row = {}): Row => ({ id: 's0', terapeuta_id: 't1', plan: 'esencial', estado: 'cancelled', mp_preapproval_id: 'pre0', suscripcion_inicio: dias(-50), suscripcion_fin: dias(12), mora_desde: null, created_at: dias(-50), ...extra })
const enTrial = { estado_cuenta: 'trial', plan: 'premium', trial_fin: dias(9) }

const aviso = (type: string, id: string) => POST(new NextRequest('https://app.example.com/api/suscripcion/webhook', { method: 'POST', body: JSON.stringify({ type, data: { id } }) }))
const correr = (get: (r: NextRequest) => Promise<Response>) => get(new NextRequest('https://app.example.com/cron', { headers: { authorization: 'Bearer secreto' } }))
const caminos: Array<[string, (id: number) => Promise<Response>]> = [
  ['webhook payment', (id) => aviso('payment', String(id))],
  ['webhook authorized_payment', (id) => aviso('subscription_authorized_payment', String(id + 1000))],
  ['cron de 10 minutos', () => correr(cronRecientes)],
  ['cron diario', () => correr(cronDiario)],
]
const cobro = async (status: string, camino = caminos[0][1], id = 1) => {
  mp.pagos = mp.pagos.filter((p) => p.id !== id).concat({ id, status })
  return camino(id)
}
const RECHAZO = 'No pudimos cobrar tu suscripción a Klia'
const RECIBIDO = '¡Pago recibido! Tu suscripción a Klia está activa'

// ── Rechazo ─────────────────────────────────────────────────────────────────

for (const [nombre, camino] of caminos) {
  test(`${nombre}: rechazado sin cobros previos cancela, bloquea y avisa una vez, sin gracia`, async () => {
    const { p, s } = cuenta()
    assert.equal((await cobro('rejected', camino)).status, 200)
    assert.equal(mp.status, 'cancelled')
    assert.deepEqual([s.estado, s.suscripcion_fin, s.mora_desde, p.estado_cuenta], ['cancelled', null, null, 'bloqueada'])
    // Los demás caminos, después: nada nuevo.
    for (const [, otro] of caminos) await otro(1)
    await aviso('subscription_preapproval', 'pre1')
    assert.deepEqual(emails.map((e) => [e.para, e.asunto]), [['ana@example.com', RECHAZO]])
    assert.ok(emails[0].html.includes('https://app.klia.com.ar/planes'))
    assert.equal(mp.cancelaciones, 1)
    assert.equal(p.estado_cuenta, 'bloqueada')
  })

  test(`${nombre}: aprobado aplica el plan en trial, bonificado y gratis, con un solo "¡Pago recibido!"`, async () => {
    for (const perfil of [enTrial, { plan: 'bonificado' }, { plan: 'gratis' }]) {
      tablas.suscripciones = []; tablas.profiles = []; tablas.pagos_suscripcion = []; emails = []; mp.pagos = []
      const { p, s } = cuenta(perfil)
      await cobro('approved', camino)
      for (const [, otro] of caminos) await otro(1)
      await aviso('subscription_preapproval', 'pre1')
      assert.deepEqual([p.estado_cuenta, p.plan, p.suscripcion_fin], ['activa', 'profesional', mp.proximo])
      assert.ok(s.suscripcion_inicio)
      assert.deepEqual(emails.map((e) => e.asunto), [RECIBIDO])
    }
  })
}

test('los dos webhooks a la vez: una cancelación aplicada y un solo email', async () => {
  const { p } = cuenta()
  mp.pagos = [{ id: 1, status: 'rejected' }]
  await Promise.all([aviso('payment', '1'), aviso('subscription_authorized_payment', '1001')])
  assert.equal(emails.length, 1)
  assert.equal(p.estado_cuenta, 'bloqueada')

  tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; emails = []; mp.status = 'authorized'
  cuenta(enTrial)
  mp.pagos = [{ id: 1, status: 'approved' }]
  await Promise.all([aviso('payment', '1'), aviso('subscription_authorized_payment', '1001')])
  assert.deepEqual(emails.map((e) => e.asunto), [RECIBIDO])
})

test('en trial: conserva la prueba y su plan; un bloqueado con prueba vigente vuelve a trial', async () => {
  const { p } = cuenta({ ...enTrial, plan: 'esencial' })
  await cobro('rejected')
  assert.deepEqual([p.estado_cuenta, p.plan], ['trial', 'esencial'])
  assert.ok(emails[0].html.includes(formatFechaAcceso(enTrial.trial_fin)))

  tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; mp.status = 'authorized'
  const b = cuenta({ trial_fin: dias(9) })
  await cobro('rejected')
  assert.deepEqual([b.p.estado_cuenta, b.p.plan], ['trial', 'premium'])
})

test('bonificada, gratis, de prueba o dada de baja: no se toca la cuenta', async () => {
  for (const [perfil, avisos] of [[{ plan: 'bonificado' }, 1], [{ plan: 'gratis' }, 1], [{ es_cuenta_prueba: true }, 0], [{ estado_cuenta: 'eliminada' }, 0]] as const) {
    tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; emails = []; mp.status = 'authorized'
    const { p, s } = cuenta(perfil)
    const antes = { ...p }
    await cobro('rejected')
    assert.deepEqual(p, antes)
    assert.equal(s.estado, 'cancelled')
    assert.equal(emails.length, avisos)
  }
})

test('con otra suscripción authorized: no se toca la cuenta', async () => {
  const { p, s } = cuenta({}, {}, [anterior({ estado: 'authorized', plan: 'profesional' })])
  await cobro('rejected')
  assert.equal(s.estado, 'cancelled')
  assert.equal(p.estado_cuenta, 'activa')
})

test('pendiente no es rechazo; si después se rechaza o MP lo anula, sí', async () => {
  for (const final of ['rejected', 'cancelled']) {
    tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; mp.status = 'authorized'; mp.pagos = []
    const { p, s } = cuenta()
    for (const estado of ['in_process', 'pending']) {
      for (const [, camino] of caminos) await cobro(estado, camino)
      assert.deepEqual([s.estado, p.estado_cuenta, p.suscripcion_fin], ['authorized', 'activa', null])
    }
    await cobro(final, caminos[2][1])
    assert.deepEqual([s.estado, p.estado_cuenta], ['cancelled', 'bloqueada'])
  }
})

test('rechazado con otro intento pendiente o aprobado en MP: no cancela', async () => {
  for (const status of ['in_process', 'approved']) {
    tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []
    const { p, s } = cuenta()
    mp.pagos = [{ id: 1, status: 'rejected' }, { id: 2, status }]
    await aviso('payment', '1')
    assert.deepEqual([s.estado, p.estado_cuenta, mp.cancelaciones], ['authorized', 'activa', 0])
  }
})

test('renovación rechazada: gracia como siempre, incluso si el pago anterior se devolvió', async () => {
  for (const estado of ['approved', 'refunded']) {
    tablas.profiles = []; tablas.suscripciones = []; emails = []
    const { p, s } = cuenta({}, { suscripcion_inicio: dias(-31) })
    tablas.pagos_suscripcion = [{ mp_payment_id: '50', suscripcion_id: 's1', estado, fecha_pago: dias(-31) }]
    await cobro('rejected')
    assert.equal(s.estado, 'authorized')
    assert.ok(s.mora_desde)
    assert.equal(p.estado_cuenta, 'activa')
    assert.equal(mp.cancelaciones, 0)
    assert.ok(emails[0].html.includes('quedará suspendida'))
  }
})

test('MP o la base caídos: no toca la cuenta, el webhook pide reintento y el cron lo termina', async () => {
  for (const falla of ['cancelar', 'GET pagos_suscripcion', 'PATCH profiles']) {
    tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; emails = []; mp.status = 'authorized'
    const { p, s } = cuenta()
    if (falla === 'cancelar') mp.cae = 'cancelar'
    else tablaCaida = falla
    assert.equal((await cobro('rejected')).status, 500, falla)
    assert.deepEqual([s.estado, p.estado_cuenta, emails.length], ['authorized', 'activa', 0], falla)
    mp.cae = 'nada'; tablaCaida = null
    await correr(cronRecientes)
    assert.deepEqual([s.estado, p.estado_cuenta, emails.length], ['cancelled', 'bloqueada', 1], falla)
  }
})

// ── Cambio de plan ──────────────────────────────────────────────────────────

test('cambio de plan rechazado: vuelve al plan anterior hasta la fecha paga y el email lo explica', async () => {
  const previa = anterior()
  const { p } = cuenta({ suscripcion_fin: previa.suscripcion_fin }, {}, [previa])
  await cobro('rejected')
  assert.deepEqual([p.estado_cuenta, p.plan, p.suscripcion_fin], ['activa', 'esencial', previa.suscripcion_fin])
  const html = emails[0].html
  assert.ok(html.includes('Conservás tu plan Esencial'))
  assert.ok(html.includes(formatFechaAcceso(previa.suscripcion_fin as string)))
  assert.ok(html.includes('La renovación automática quedó cancelada'))

  // El vencimiento se decide por la suscripción paga, no por la que falló.
  assert.equal(await cortarSiVencio(serviceClient(), p as never), false)
  previa.suscripcion_fin = p.suscripcion_fin = dias(-2)
  assert.equal(await cortarSiVencio(serviceClient(), p as never), true)
})

test('cambio de plan con la anterior vencida o en mora: no hay período que conservar', async () => {
  for (const extra of [{ suscripcion_fin: dias(-3) }, { mora_desde: dias(-3) }]) {
    tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; mp.status = 'authorized'
    const { p } = cuenta({}, {}, [anterior(extra)])
    await cobro('rejected')
    assert.equal(p.estado_cuenta, 'bloqueada')
  }
})

test('rechazo mientras /procesar cancela la anterior: espera y después conserva el período', async () => {
  const previa = anterior({ estado: 'authorized' })
  const { p, s } = cuenta({}, { created_at: new Date().toISOString() }, [previa])
  assert.equal((await cobro('rejected')).status, 500)
  assert.deepEqual([s.estado, mp.cancelaciones], ['authorized', 0])
  previa.estado = 'cancelled'
  assert.equal((await cobro('rejected')).status, 200)
  assert.deepEqual([p.estado_cuenta, p.plan], ['activa', 'esencial'])
})

test('cambio de plan aprobado: plan nuevo y fecha nueva', async () => {
  const { p } = cuenta({ suscripcion_fin: dias(12) }, {}, [anterior()])
  await cobro('approved')
  assert.deepEqual([p.plan, p.suscripcion_fin], ['profesional', mp.proximo])
})

// ── Contratación ────────────────────────────────────────────────────────────

test('al contratar solo cambia el plan de quien no está en trial, bonificado o gratis', () => {
  const c = (estado_cuenta: string, plan: string, trial_fin = dias(-1)) => cambiaAlContratar({ estado_cuenta, plan, trial_fin })
  assert.deepEqual([c('trial', 'premium', dias(5)), c('activa', 'bonificado'), c('activa', 'gratis')], [false, false, false])
  assert.deepEqual([c('trial', 'premium'), c('activa', 'esencial'), c('bloqueada', 'premium'), c('cancelada', 'esencial'), c('bloqueada', 'bonificado')], [true, true, true, true, true])
})

test('contratar: el primer mail avisa que se está procesando el cobro', async () => {
  const { p } = cuenta(enTrial)
  assert.equal(await aplicarContratacion(serviceClient(), p as never, { id: 's1', plan: 'profesional' }), 'ok')
  assert.deepEqual([p.estado_cuenta, p.plan], ['trial', 'premium'])
  assert.equal(emails[0].asunto, 'Tu suscripción a Klia: estamos procesando el primer cobro')
  assert.ok(emails[0].html.includes('estamos procesando el primer cobro'))
  assert.ok(!emails[0].html.includes('Pago recibido'))
})

test('contratar: si el pago ya se aprobó, no manda el mail de "procesando"', async () => {
  const { p } = cuenta(enTrial)
  await cobro('approved')
  await aplicarContratacion(serviceClient(), { ...p, estado_cuenta: 'trial' } as never, { id: 's1', plan: 'profesional' })
  assert.deepEqual(emails.map((e) => e.asunto), [RECIBIDO])
})

test('contratar: el rechazo llegó antes de terminar, la cuenta no queda activa', async () => {
  const { p } = cuenta({ estado_cuenta: 'bloqueada', plan: 'premium' })
  await cobro('rejected')
  assert.equal(await aplicarContratacion(serviceClient(), { ...p } as never, { id: 's1', plan: 'profesional' }), 'rechazada')
  assert.equal(p.estado_cuenta, 'bloqueada')
  assert.deepEqual(emails.map((e) => e.asunto), [RECHAZO])
})

test('prueba que vence con el cobro en proceso: sigue con acceso; sin suscripción se bloquea', async () => {
  const { p } = cuenta({ estado_cuenta: 'trial', plan: 'premium', trial_fin: dias(-1) })
  tablas.profiles.push({ ...p, id: 't2', email_bloqueada_enviado: true })
  await correr(cronTrials)
  assert.deepEqual([p.estado_cuenta, p.plan], ['activa', 'profesional'])
  assert.equal(tablas.profiles[1].estado_cuenta, 'bloqueada')
  assert.equal(await activarSiEsperaCobro(serviceClient(), 't2'), null)
})

// ── Avisos de la suscripción en MP ──────────────────────────────────────────

test('aviso authorized sin ningún cobro: no activa, no da fecha en el perfil ni manda email', async () => {
  const { p, s } = cuenta(enTrial)
  await aviso('subscription_preapproval', 'pre1')
  assert.deepEqual([p.estado_cuenta, p.plan, p.suscripcion_fin, emails.length], ['trial', 'premium', null, 0])
  assert.equal(s.suscripcion_inicio, null)
})

test('aviso authorized atrasado: no revive una cancelada', async () => {
  const { p, s } = cuenta({ estado_cuenta: 'bloqueada' }, { estado: 'cancelled' })
  await aviso('subscription_preapproval', 'pre1')
  assert.deepEqual([s.estado, p.estado_cuenta], ['cancelled', 'bloqueada'])
})

test('MP pausa o cancela sola tras el rechazo: misma regla, sin mes gratis', async () => {
  for (const status of ['paused', 'cancelled']) {
    tablas.profiles = []; tablas.suscripciones = []; tablas.pagos_suscripcion = []; emails = []
    const { p, s } = cuenta({}, { suscripcion_fin: dias(30) })
    mp.status = status
    mp.pagos = [{ id: 1, status: 'rejected' }]
    assert.equal((await aviso('subscription_preapproval', 'pre1')).status, 200)
    assert.deepEqual([s.estado, s.suscripcion_fin, p.estado_cuenta], ['cancelled', null, 'bloqueada'], status)
    assert.deepEqual(emails.map((e) => e.asunto), [RECHAZO])
  }
})

test('pausa sin ningún cobro resuelto: no bloquea una prueba vigente', async () => {
  const { p, s } = cuenta(enTrial)
  mp.status = 'paused'
  await aviso('subscription_preapproval', 'pre1')
  assert.deepEqual([s.estado, p.estado_cuenta, emails.length], ['paused', 'trial', 0])
})

test('cancelación en MP con MP caído al leer los cobros: pide reintento', async () => {
  const { s } = cuenta()
  mp.status = 'cancelled'
  const leer = preApproval.get
  mp.cae = 'leer'
  preApproval.get = (async () => ({ status: 'cancelled', next_payment_date: null })) as never
  assert.equal((await aviso('subscription_preapproval', 'pre1')).status, 500)
  assert.equal(s.estado, 'authorized')
  preApproval.get = leer
})

test('cancela desde la app sin ningún cobro: sin mes gratis; con un aprobado sin registrar, lo respeta', async () => {
  const cancelar = async () => {
    const db = serviceClient()
    const plan = await prepararCancelacion(db, 's1', consultarFechaMP)
    assert.ok(plan)
    return aplicarCancelacion(db, plan)
  }
  const a = cuenta({}, { suscripcion_fin: dias(30) })
  assert.deepEqual(await cancelar(), { accesoHasta: null })
  assert.equal(a.p.estado_cuenta, 'bloqueada')
  assert.deepEqual(emails.map((e) => e.asunto), ['Tu suscripción a Klia fue cancelada'])

  tablas.profiles = []; tablas.suscripciones = []; emails = []
  const b = cuenta()
  mp.pagos = [{ id: 1, status: 'approved' }]
  assert.deepEqual(await cancelar(), { accesoHasta: mp.proximo })
  assert.equal(await cortarSiVencio(serviceClient(), b.p as never), false)
  assert.equal(b.p.estado_cuenta, 'activa')
})

test('pago aprobado después de cancelar: respeta el mes y avisa a hola@klia.com.ar una vez', async () => {
  const { p } = cuenta()
  await cobro('rejected')
  await cobro('approved', caminos[0][1], 2)
  await correr(cronDiario)
  assert.deepEqual([p.estado_cuenta, p.plan, p.suscripcion_fin], ['activa', 'profesional', mp.proximo])
  assert.deepEqual(emails.map((e) => e.para), ['ana@example.com', 'hola@klia.com.ar'])
  assert.ok(!emails[1].html.includes('ana@example.com'))
})

test('"¡Pago recibido!" con Brevo caído: el plan se aplica igual y el mail sale en el reintento', async () => {
  const { p } = cuenta(enTrial)
  brevoCaido = true
  assert.equal((await cobro('approved')).status, 500)
  assert.equal(p.plan, 'profesional')
  brevoCaido = false
  await correr(cronRecientes)
  await correr(cronDiario)
  assert.deepEqual(emails.map((e) => e.asunto), [RECIBIDO])
})

test('cierre a medias: el layout termina de bloquear, salvo fecha futura cargada desde OPS', async () => {
  const { p } = cuenta({}, { estado: 'cancelled' })
  p.suscripcion_fin = dias(5)
  assert.equal(await cortarSiVencio(serviceClient(), p as never), false)
  p.suscripcion_fin = null
  assert.equal(await cortarSiVencio(serviceClient(), p as never), true)
  assert.equal(p.estado_cuenta, 'bloqueada')
  await restaurarCuenta(serviceClient(), { id: 's1', terapeuta_id: 't1' })
  assert.equal(p.estado_cuenta, 'bloqueada')
})
