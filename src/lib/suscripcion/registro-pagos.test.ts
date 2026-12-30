// Corre con: npx tsx --test src/lib/suscripcion/registro-pagos.test.ts
// Base, Mercado Pago y email simulados: no toca servicios reales.
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { conciliarPagosRecientes, conciliarSuscripcion, dentroDeVentana, VENTANA_HORAS } from './conciliacion'
import type { DetallePago } from './mp'
import { ErrorReintentable, procesarAuthorizedPayment, procesarPayment, type AuthorizedPayment } from './webhook-pagos'
import { guardarPagoSuscripcion, registrarPagoSuscripcion, type DatosPagoSuscripcion } from './pagos'
import { avisarDatosFacturacion } from '@/lib/facturacion/aviso'
import { POST } from '@/app/api/suscripcion/webhook/route'
import { GET } from '@/app/api/cron/conciliar-pagos-recientes/route'

type Row = Record<string, unknown>
type Db = Parameters<typeof procesarPayment>[0]

function crearDbFake(tablas: Record<string, Row[]>, fallan: string[] = []): Db {
  const from = (tabla: string) => {
    let filas = (tablas[tabla] ??= [])
    let patch: Row | null = null
    const error = fallan.includes(tabla) ? { message: 'sin conexión' } : null
    const ejecutar = () => {
      if (error) return []
      if (patch) for (const f of filas) Object.assign(f, patch)
      return filas.map((f) => ({ ...f }))
    }
    const filtrar = (fn: (r: Row) => boolean) => { filas = filas.filter(fn); return api }
    const api = {
      select: () => api,
      update: (p: Row) => { patch = p; return api },
      upsert: async (fila: Row, { onConflict }: { onConflict: string }) => {
        if (error) return { error }
        const previa = tablas[tabla].find((r) => r[onConflict] === fila[onConflict])
        if (previa) Object.assign(previa, fila)
        else tablas[tabla].push({ ...fila })
        return { error: null }
      },
      eq: (c: string, v: unknown) => filtrar((r) => r[c] === v),
      is: (c: string, v: unknown) => filtrar((r) => (r[c] ?? null) === v),
      not: (c: string) => filtrar((r) => r[c] != null),
      in: (c: string, vs: unknown[]) => filtrar((r) => vs.includes(r[c])),
      gte: (c: string, v: string) => filtrar((r) => String(r[c]) >= v),
      order: () => api,
      limit: (n: number) => { filas = filas.slice(0, n); return api },
      maybeSingle: async () => ({ data: ejecutar()[0] ?? null, error }),
      then: (ok: (v: unknown) => void) => ok({ data: error ? null : ejecutar(), error }),
    }
    return api
  }
  return { from } as unknown as Db
}

const hace = (horas: number) => new Date(Date.now() - horas * 60 * 60 * 1000).toISOString()
const sub = (extra: Row = {}): Row => ({ id: 's1', terapeuta_id: 't1', plan: 'esencial', estado: 'authorized', mp_preapproval_id: 'pre1', created_at: hace(1), ...extra })
const cobro = (extra: Partial<AuthorizedPayment> = {}): AuthorizedPayment => ({
  id: 70, preapproval_id: 'pre1', debit_date: hace(1), payment: { id: 99, status: 'approved', transaction_amount: 15000 }, ...extra,
})
const pagoMP: DetallePago = { status: 'approved', transaction_amount: 15000, date_approved: hace(1), date_created: hace(1) }
const errorMP = (status: number) => async () => { throw { status, message: 'error de MP' } }
const sinRespuesta = async () => { throw new Error('timeout') }

function deps(extra: Row = {}) {
  return {
    obtenerAuthorizedPayment: async () => cobro(),
    buscarAuthorizedPayments: async () => [cobro()],
    obtenerPago: async () => pagoMP,
    // Solo la escritura: mora y vencimiento tienen sus propios tests.
    registrarPago: guardarPagoSuscripcion,
    ...extra,
  } as Parameters<typeof procesarPayment>[2] & Parameters<typeof procesarAuthorizedPayment>[3]
}

const logs = { error: console.error, log: console.log }
beforeEach(() => { console.error = () => {}; console.log = () => {} })
afterEach(() => { Object.assign(console, logs) })

// ── Registrar dos veces ─────────────────────────────────────────────────────

test('el mismo pago por los dos webhooks y por el cron: una sola fila', async () => {
  const t = { suscripciones: [sub()], pagos_suscripcion: [] as Row[] }
  const db = crearDbFake(t)
  await procesarAuthorizedPayment(db, '70', null, deps())
  await procesarPayment(db, '99', deps())
  await conciliarSuscripcion(db, sub() as never, { evaluarMora: false }, deps())
  assert.equal(t.pagos_suscripcion.length, 1)
  assert.equal(t.pagos_suscripcion[0].mp_payment_id, '99')
})

test('el aviso de datos de facturación sale una sola vez', async () => {
  const db = crearDbFake({ profiles: [{ id: 't1', nombre: 'Ana', email: 'ana@example.com', cuit: null, facturacion_aviso_enviado_at: null }] })
  let emails = 0
  const enviar = { enviarEmail: (async () => { emails++; return { messageId: null } }) as never }
  await avisarDatosFacturacion(db, 't1', enviar)
  await avisarDatosFacturacion(db, 't1', enviar)
  assert.equal(emails, 1)
})

test('registrarPago informa si guardó; un pendiente sin mora no lee la suscripción', async () => {
  const pago = { terapeuta_id: 't1', suscripcion_id: 's1', mp_payment_id: '99', mp_preapproval_id: 'pre1', plan: 'esencial', monto_bruto: 1, monto_neto: null, estado: 'in_process', fecha_pago: hace(1), raw: {} } satisfies DatosPagoSuscripcion
  const registrar = async (fallan: string[], evaluarMora: boolean) => {
    const leidas: string[] = []
    const base = crearDbFake({ suscripciones: [sub()] }, fallan)
    const db = { from: (t: string) => { leidas.push(t); return base.from(t as never) } } as unknown as Db
    return { guardado: await registrarPagoSuscripcion(db, pago, { evaluarMora }), leidas }
  }
  assert.deepEqual(await registrar([], false), { guardado: true, leidas: ['pagos_suscripcion'] })
  assert.equal((await registrar(['pagos_suscripcion'], false)).guardado, false)
  assert.ok((await registrar([], true)).leidas.includes('suscripciones'))
})

// ── subscription_authorized_payment ─────────────────────────────────────────

test('cobro de suscripción: 404, 5xx, 429 y sin respuesta reintentan', async () => {
  const db = crearDbFake({ suscripciones: [sub()] })
  for (const falla of [errorMP(404), errorMP(500), errorMP(503), errorMP(429), sinRespuesta]) {
    await assert.rejects(procesarAuthorizedPayment(db, '70', null, deps({ obtenerAuthorizedPayment: falla })), ErrorReintentable)
    await assert.rejects(procesarAuthorizedPayment(db, '70', null, deps({ obtenerPago: falla })), ErrorReintentable)
  }
})

test('cobro de suscripción: un 400 de MP no reintenta', async () => {
  const t = { suscripciones: [sub()], pagos_suscripcion: [] as Row[] }
  await procesarAuthorizedPayment(crearDbFake(t), '70', null, deps({ obtenerAuthorizedPayment: errorMP(400) }))
  assert.equal(t.pagos_suscripcion.length, 0)
})

test('cobro de suscripción: falla de la base al leer o al guardar reintenta', async () => {
  for (const tabla of ['suscripciones', 'pagos_suscripcion']) {
    const db = crearDbFake({ suscripciones: [sub()] }, [tabla])
    await assert.rejects(procesarAuthorizedPayment(db, '70', null, deps()), ErrorReintentable)
  }
})

test('cobro sin suscripción guardada: reintenta solo durante las primeras 48 h', async () => {
  const db = crearDbFake({ suscripciones: [] })
  const con = (extra: Partial<AuthorizedPayment>) => deps({ obtenerAuthorizedPayment: async () => cobro(extra) })
  await assert.rejects(procesarAuthorizedPayment(db, '70', null, con({ debit_date: hace(47) })), ErrorReintentable)
  await procesarAuthorizedPayment(db, '70', null, con({ debit_date: hace(49) }))
  // Sin fecha en el cobro se usa la del aviso; sin ninguna, no reintenta.
  await assert.rejects(procesarAuthorizedPayment(db, '70', hace(1), con({ debit_date: undefined })), ErrorReintentable)
  await procesarAuthorizedPayment(db, '70', null, con({ debit_date: undefined }))
})

test('authorized_payment sin payment vinculado: no reintenta, como hasta ahora', async () => {
  await procesarAuthorizedPayment(crearDbFake({ suscripciones: [sub()] }), '70', null, deps({ obtenerAuthorizedPayment: async () => cobro({ payment: undefined }) }))
})

// ── payment ─────────────────────────────────────────────────────────────────

test('payment: 5xx y sin respuesta reintentan; 404 no', async () => {
  const db = crearDbFake({ suscripciones: [sub()] })
  await assert.rejects(procesarPayment(db, '99', deps({ obtenerPago: errorMP(500) })), ErrorReintentable)
  await assert.rejects(procesarPayment(db, '99', deps({ obtenerPago: sinRespuesta })), ErrorReintentable)
  await procesarPayment(db, '99', deps({ obtenerPago: errorMP(404) }))
})

test('payment ajeno a las suscripciones: no reintenta ni guarda', async () => {
  const t = { suscripciones: [sub()], pagos_suscripcion: [] as Row[] }
  await procesarPayment(crearDbFake(t), '555', deps())
  assert.equal(t.pagos_suscripcion.length, 0)
})

test('payment con la búsqueda incompleta: reintenta, salvo que otra suscripción lo resuelva', async () => {
  const t = { suscripciones: [sub({ id: 's0', mp_preapproval_id: 'pre0' }), sub()], pagos_suscripcion: [] as Row[] }
  const falla = (id: string) => deps({ buscarAuthorizedPayments: async (p: string) => (p === id ? errorMP(500)() : p === 'pre1' ? [cobro()] : []) })
  await assert.rejects(procesarPayment(crearDbFake(t), '99', falla('pre1')), ErrorReintentable)
  await procesarPayment(crearDbFake(t), '99', falla('pre0'))
  assert.equal(t.pagos_suscripcion[0].suscripcion_id, 's1')
})

test('payment: un 400 al buscar no reintenta; una falla de la base sí', async () => {
  await procesarPayment(crearDbFake({ suscripciones: [sub()] }), '99', deps({ buscarAuthorizedPayments: errorMP(400) }))
  for (const tabla of ['suscripciones', 'pagos_suscripcion']) {
    await assert.rejects(procesarPayment(crearDbFake({ suscripciones: [sub()] }, [tabla]), '99', deps()), ErrorReintentable)
  }
})

// ── Cron de 10 minutos ──────────────────────────────────────────────────────

test('solo revisa suscripciones recientes, con preapproval y el primer cobro sin resolver, y sin mora', async () => {
  const t = {
    suscripciones: [
      sub({ id: 'nueva', mp_preapproval_id: 'a' }),
      sub({ id: 'cancelada', mp_preapproval_id: 'b', estado: 'cancelled' }),
      sub({ id: 'pausada', mp_preapproval_id: 'c', estado: 'paused' }),
      sub({ id: 'vieja', mp_preapproval_id: 'd', created_at: hace(VENTANA_HORAS + 1) }),
      sub({ id: 'sin-preapproval', mp_preapproval_id: null }),
      sub({ id: 'con-pago', mp_preapproval_id: 'e', suscripcion_inicio: hace(1) }),
      sub({ id: 'pendiente', mp_preapproval_id: 'f' }),
    ],
    pagos_suscripcion: [{ mp_payment_id: '1', suscripcion_id: 'con-pago' }, { mp_payment_id: '2', suscripcion_id: 'pendiente', estado: 'in_process' }] as Row[],
  }
  const consultadas: string[] = []
  const opciones: unknown[] = []
  let id = 100
  const r = await conciliarPagosRecientes(crearDbFake(t), {
    buscarAuthorizedPayments: async (p) => { consultadas.push(p); return [{ id: 1, payment: { id: id++ } }] },
    obtenerPago: async () => pagoMP,
    registrarPago: async (db, pago, o) => { opciones.push(o); return guardarPagoSuscripcion(db, pago) },
  })
  assert.deepEqual(consultadas, ['a', 'b', 'f'])
  assert.deepEqual(opciones, Array(3).fill({ evaluarMora: false }))
  assert.deepEqual(r, { pendientes: 3, pagosConciliados: 3, pagosSaltados: 0, errores: 0 })
  assert.equal(t.pagos_suscripcion.length, 5)
})

test('una suscripción que falla en MP no corta las demás', async () => {
  const db = crearDbFake({ suscripciones: [sub({ id: 'x', mp_preapproval_id: 'x' }), sub()] })
  const r = await conciliarPagosRecientes(db, deps({ buscarAuthorizedPayments: async (p: string) => (p === 'x' ? errorMP(500)() : [cobro()]) }))
  assert.deepEqual(r, { pendientes: 2, pagosConciliados: 1, pagosSaltados: 0, errores: 1 })
})

test('dentroDeVentana: sin fecha o con fecha inválida es false', () => {
  assert.equal(dentroDeVentana(null), false)
  assert.equal(dentroDeVentana('x'), false)
  assert.equal(dentroDeVentana(hace(1)), true)
})

// ── Rutas completas, con la red simulada ────────────────────────────────────

async function conRed(responder: (url: string) => Response, fn: (pedidas: string[]) => Promise<void>) {
  const fetchReal = globalThis.fetch
  const env = { ...process.env }
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k', CRON_SECRET: 'secreto' })
  delete process.env.MP_WEBHOOK_SECRET
  const pedidas: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    pedidas.push(url)
    return responder(url)
  }) as typeof fetch
  try { await fn(pedidas) } finally { globalThis.fetch = fetchReal; process.env = env }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const webhook = (body: string) => POST(new NextRequest('https://app.example.com/api/suscripcion/webhook', { method: 'POST', body }))

test('webhook: el 404 de MP del caso real responde 500 para que reintente', async () => {
  await conRed(() => json({ message: 'not found' }, 404), async () => {
    assert.equal((await webhook(JSON.stringify({ type: 'subscription_authorized_payment', data: { id: '7035464709' } }))).status, 500)
  })
})

test('webhook: sin id, otro tipo de aviso o body inválido siguen respondiendo 200', async () => {
  await conRed(() => json({}, 500), async (pedidas) => {
    for (const body of ['{"type":"payment"}', '{"type":"otro","data":{"id":"1"}}', 'no es json']) {
      assert.equal((await webhook(body)).status, 200)
    }
    assert.equal(pedidas.length, 0)
  })
})

test('cron: sin CRON_SECRET da 401; sin pendientes no llama a MP; si falla la base da 500', async () => {
  const correr = (auth?: string) => GET(new NextRequest('https://app.example.com/api/cron/conciliar-pagos-recientes', { headers: auth ? { authorization: auth } : {} }))
  await conRed(() => json([]), async (pedidas) => {
    assert.equal((await correr()).status, 401)
    assert.equal(pedidas.length, 0)
    const res = await correr('Bearer secreto')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { pendientes: 0, pagosConciliados: 0, pagosSaltados: 0, errores: 0 })
    assert.equal(pedidas.length, 1)
    assert.ok(pedidas[0].startsWith('https://db.example.com/rest/v1/suscripciones'))
  })
  await conRed(() => json({ message: 'x' }, 400), async () => {
    assert.equal((await correr('Bearer secreto')).status, 500)
  })
})
