// Corre con: npx tsx --test src/lib/suscripcion/mora.test.ts
// db y enviarEmail van inyectados/mockeados — sin tocar Supabase ni Brevo reales.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluarMora } from './mora'

type Row = Record<string, unknown>

// Fake mínimo pero genérico de un cliente estilo supabase-js: sostiene
// tablas en memoria y soporta las cadenas que usa evaluarMora
// (select/eq/neq/in/gt/is/order/limit/update, terminadas en maybeSingle()
// o awaiteadas directo sin terminal, como hace el código real).
function crearDbFake(tablas: Record<string, Row[]>) {
  function builder(tabla: string) {
    const filtros: Array<(r: Row) => boolean> = []
    let ordenCol: string | null = null
    let ordenAsc = true
    let limite: number | null = null
    let pendingUpdate: Record<string, unknown> | null = null

    function filasFiltradas(): Row[] {
      let filas = (tablas[tabla] ?? []).filter((r) => filtros.every((f) => f(r)))
      if (ordenCol) {
        const col = ordenCol
        filas = [...filas].sort((a, b) => {
          const av = a[col] as string | number
          const bv = b[col] as string | number
          if (av === bv) return 0
          return (av < bv ? -1 : 1) * (ordenAsc ? 1 : -1)
        })
      }
      if (limite != null) filas = filas.slice(0, limite)
      return filas
    }

    function aplicarUpdate(): Row[] {
      const matched = (tablas[tabla] ?? []).filter((r) => filtros.every((f) => f(r)))
      for (const r of matched) Object.assign(r, pendingUpdate)
      return matched
    }

    const api = {
      select() {
        return api
      },
      eq(col: string, val: unknown) {
        filtros.push((r) => r[col] === val)
        return api
      },
      neq(col: string, val: unknown) {
        filtros.push((r) => r[col] !== val)
        return api
      },
      gt(col: string, val: unknown) {
        filtros.push((r) => r[col] != null && (r[col] as string) > (val as string))
        return api
      },
      in(col: string, vals: unknown[]) {
        filtros.push((r) => vals.includes(r[col]))
        return api
      },
      is(col: string, val: null) {
        filtros.push((r) => r[col] === val)
        return api
      },
      order(col: string, opts?: { ascending?: boolean }) {
        ordenCol = col
        ordenAsc = opts?.ascending !== false
        return api
      },
      limit(n: number) {
        limite = n
        return api
      },
      update(patch: Record<string, unknown>) {
        pendingUpdate = patch
        return api
      },
      async maybeSingle() {
        if (pendingUpdate) {
          const matched = aplicarUpdate()
          return { data: matched[0] ?? null, error: null }
        }
        const filas = filasFiltradas()
        return { data: filas[0] ?? null, error: null }
      },
      then(resolve: (v: { data: Row[] | null; error: null }) => void) {
        if (pendingUpdate) {
          resolve({ data: aplicarUpdate(), error: null })
          return
        }
        resolve({ data: filasFiltradas(), error: null })
      },
    }
    return api
  }

  return { from: (tabla: string) => builder(tabla) } as unknown as Parameters<typeof evaluarMora>[0]
}

function enviarEmailFake(resultado: 'ok' | 'falla' = 'ok') {
  const llamadas: unknown[] = []
  return {
    llamadas,
    fn: (async (args: unknown) => {
      llamadas.push(args)
      if (resultado === 'falla') throw new Error('Brevo caído')
      return { messageId: 'msg-1' }
    }) as Parameters<typeof evaluarMora>[2]['enviarEmail'],
  }
}

const DIA_MS = 24 * 60 * 60 * 1000
const haceDias = (n: number) => new Date(Date.now() - n * DIA_MS).toISOString()
// La gracia es solo para renovaciones: tiene que haber un cobro anterior.
const cobroPrevio = (suscripcion_id: string) => ({ suscripcion_id, estado: 'approved', fecha_pago: haceDias(40) })

test('renovación rechazada: entra en mora, avisa, no bloquea dentro de la gracia', async () => {
  const fechaRechazo = haceDias(1)
  const suscripciones = [{ id: 's1', terapeuta_id: 't1', mora_desde: null, estado: 'authorized', plan: 'profesional', created_at: '2026-01-01T00:00:00Z' }]
  const profiles = [{ id: 't1', nombre: 'Ana', email: 'ana@x.com', es_cuenta_prueba: false, estado_cuenta: 'activa' }]
  const pagos_suscripcion = [cobroPrevio('s1'), { suscripcion_id: 's1', estado: 'rejected', fecha_pago: fechaRechazo }]
  const configuracion_global = [{ id: 1, dias_gracia_pago: 7 }]

  const db = crearDbFake({ suscripciones, profiles, pagos_suscripcion, configuracion_global })
  const { llamadas, fn } = enviarEmailFake()

  await evaluarMora(db, 's1', { enviarEmail: fn })

  assert.equal(suscripciones[0].mora_desde, fechaRechazo)
  assert.equal(llamadas.length, 1)
  assert.equal(profiles[0].estado_cuenta, 'activa')
})

test('rechazo + aprobado posterior: sale de mora y reactiva la cuenta', async () => {
  const fechaRechazo = haceDias(10)
  const fechaAprobado = haceDias(5)
  const suscripciones = [{ id: 's2', terapeuta_id: 't2', mora_desde: fechaRechazo, estado: 'authorized', plan: 'esencial', created_at: '2026-01-01T00:00:00Z' }]
  const profiles = [{ id: 't2', nombre: 'Bea', email: 'bea@x.com', es_cuenta_prueba: false, estado_cuenta: 'bloqueada' }]
  const pagos_suscripcion = [
    { suscripcion_id: 's2', estado: 'rejected', fecha_pago: fechaRechazo },
    { suscripcion_id: 's2', estado: 'approved', fecha_pago: fechaAprobado },
  ]
  const configuracion_global = [{ id: 1, dias_gracia_pago: 7 }]

  const db = crearDbFake({ suscripciones, profiles, pagos_suscripcion, configuracion_global })
  const { llamadas, fn } = enviarEmailFake()

  await evaluarMora(db, 's2', { enviarEmail: fn })

  assert.equal(suscripciones[0].mora_desde, null)
  assert.equal(profiles[0].estado_cuenta, 'activa')
  assert.equal(llamadas.length, 0)
})

test('mora de más de los días de gracia: bloquea la cuenta', async () => {
  const fechaRechazo = haceDias(10) // > 7 días de gracia
  const suscripciones = [{ id: 's3', terapeuta_id: 't3', mora_desde: null, estado: 'authorized', plan: 'premium', created_at: '2026-01-01T00:00:00Z' }]
  const profiles = [{ id: 't3', nombre: 'Caro', email: 'caro@x.com', es_cuenta_prueba: false, estado_cuenta: 'activa' }]
  const pagos_suscripcion = [cobroPrevio('s3'), { suscripcion_id: 's3', estado: 'rejected', fecha_pago: fechaRechazo }]
  const configuracion_global = [{ id: 1, dias_gracia_pago: 7 }]

  const db = crearDbFake({ suscripciones, profiles, pagos_suscripcion, configuracion_global })
  const { llamadas, fn } = enviarEmailFake()

  await evaluarMora(db, 's3', { enviarEmail: fn })

  assert.equal(suscripciones[0].mora_desde, fechaRechazo)
  assert.equal(profiles[0].estado_cuenta, 'bloqueada')
  assert.equal(llamadas.length, 1) // recién entra en mora en esta corrida, también avisa
})

test('envío del aviso falla: se revierte mora_desde y no bloquea, para que el cron reintente', async () => {
  const fechaRechazo = haceDias(10) // > 7 días de gracia, para ver que tampoco bloquea
  const suscripciones = [{ id: 's4', terapeuta_id: 't4', mora_desde: null, estado: 'authorized', plan: 'premium', created_at: '2026-01-01T00:00:00Z' }]
  const profiles = [{ id: 't4', nombre: 'Dani', email: 'dani@x.com', es_cuenta_prueba: false, estado_cuenta: 'activa' }]
  const pagos_suscripcion = [cobroPrevio('s4'), { suscripcion_id: 's4', estado: 'rejected', fecha_pago: fechaRechazo }]
  const configuracion_global = [{ id: 1, dias_gracia_pago: 7 }]

  const db = crearDbFake({ suscripciones, profiles, pagos_suscripcion, configuracion_global })
  const { llamadas, fn } = enviarEmailFake('falla')

  await assert.doesNotReject(evaluarMora(db, 's4', { enviarEmail: fn }))

  assert.equal(llamadas.length, 1) // se intentó enviar
  assert.equal(suscripciones[0].mora_desde, null) // revertido, no queda "perdido" en mora sin aviso
  assert.equal(profiles[0].estado_cuenta, 'activa') // no se bloqueó con el aviso sin confirmar
})

test('primer cobro rechazado: no hay mora ni gracia; después de un pago devuelto, sí', async () => {
  const correr = async (previos: Row[]) => {
    const suscripciones = [{ id: 's5', terapeuta_id: 't5', mora_desde: null, estado: 'authorized', plan: 'premium', created_at: '2026-01-01T00:00:00Z' }]
    const profiles = [{ id: 't5', nombre: 'Eva', email: 'eva@x.com', es_cuenta_prueba: false, estado_cuenta: 'activa' }]
    const pagos_suscripcion = [...previos, { suscripcion_id: 's5', estado: 'rejected', fecha_pago: haceDias(1) }]
    const { llamadas, fn } = enviarEmailFake()
    await evaluarMora(crearDbFake({ suscripciones, profiles, pagos_suscripcion, configuracion_global: [{ id: 1, dias_gracia_pago: 7 }] }), 's5', { enviarEmail: fn })
    return { enMora: suscripciones[0].mora_desde != null, emails: llamadas.length }
  }
  assert.deepEqual(await correr([]), { enMora: false, emails: 0 })
  assert.deepEqual(await correr([{ ...cobroPrevio('s5'), estado: 'refunded' }]), { enMora: true, emails: 1 })
})
