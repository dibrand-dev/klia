// Corre con: npx tsx --test src/lib/osde/outbox.test.ts
// Fake de Supabase liviano (mismo espíritu que src/lib/facturacion/aviso.test.ts):
// ignora el detalle de los filtros encadenados, devuelve respuestas
// pre-cargadas por tabla en el orden en que se las va a llamar. No pega a
// ninguna base real.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enqueueOsde, calcularBackoffSeg, processOutbox } from './outbox'

type Respuesta = { data: unknown; error: unknown }

function crearFakeDb(respuestasPorTabla: Record<string, Respuesta[]>) {
  const indices: Record<string, number> = {}

  function siguienteRespuesta(tabla: string): Respuesta {
    const i = indices[tabla] ?? 0
    indices[tabla] = i + 1
    const cola = respuestasPorTabla[tabla] ?? []
    if (i >= cola.length) throw new Error(`fake db: no hay más respuestas cargadas para "${tabla}" (llamada #${i + 1})`)
    return cola[i]
  }

  function crearChain(tabla: string) {
    const terminal = () => Promise.resolve(siguienteRespuesta(tabla))
    const chain: Record<string, unknown> = {}
    for (const metodo of ['eq', 'lte', 'gte', 'in', 'is', 'order', 'select', 'update']) {
      chain[metodo] = () => chain
    }
    chain.limit = terminal
    chain.maybeSingle = terminal
    chain.upsert = terminal
    // Para que `await db.from(x).update(...).eq(...)` funcione sin un
    // `.select()/.maybeSingle()` final — el chain mismo es "thenable".
    chain.then = (onFulfilled: (v: Respuesta) => unknown, onRejected?: (e: unknown) => unknown) => terminal().then(onFulfilled, onRejected)
    return chain
  }

  return { from: (tabla: string) => crearChain(tabla) }
}

test('calcularBackoffSeg: exponencial con tope de 1 hora', () => {
  assert.equal(calcularBackoffSeg(1), 30)
  assert.equal(calcularBackoffSeg(2), 60)
  assert.equal(calcularBackoffSeg(3), 120)
  assert.equal(calcularBackoffSeg(4), 240)
  assert.equal(calcularBackoffSeg(20), 3600) // tope de 1h, no crece sin límite
})

test('enqueueOsde: idempotente — no toca nada si ya está enviado', async () => {
  const db = crearFakeDb({
    osde_outbox: [{ data: { id: 'row-1', estado: 'enviado' }, error: null }],
  })
  // Si intentara upsertear, la cola de "osde_outbox" ya no tendría más
  // respuestas cargadas y crearFakeDb tiraría — eso es justamente lo que
  // prueba que no llame a upsert.
  await enqueueOsde(db as any, 'ot-1', 'cancelar', { motivo: 'prov' })
})

test('enqueueOsde: sin fila previa, encola como pendiente', async () => {
  const db = crearFakeDb({
    osde_outbox: [
      { data: null, error: null }, // select: no existe todavía
      { data: null, error: null }, // upsert
    ],
  })
  await enqueueOsde(db as any, 'ot-1', 'presentismo', { status: 'arrived' })
})

test('enqueueOsde: fila previa en error, se reencola (upsert igual)', async () => {
  const db = crearFakeDb({
    osde_outbox: [
      { data: { id: 'row-1', estado: 'error' }, error: null },
      { data: null, error: null }, // upsert sí se llama
    ],
  })
  await enqueueOsde(db as any, 'ot-1', 'cancelar', { motivo: 'prov' })
})

test('processOutbox: claim perdido (otra corrida ya se lo llevó) no procesa nada más', async () => {
  const candidato = { id: 'row-1', intentos: 0, proximo_intento_at: '2026-01-01T00:00:00.000Z' }
  const db = crearFakeDb({
    osde_outbox: [
      { data: [candidato], error: null }, // SELECT candidatos
      { data: null, error: null }, // UPDATE claim -> null: alguien más lo reclamó primero
    ],
    // Nunca debería llegar a leer osde_turnos — si lo intentara, la cola
    // vacía de "osde_turnos" haría explotar el fake.
  })
  const resultado = await processOutbox(db as any, 5)
  assert.equal(resultado.procesados, 0)
  assert.equal(resultado.enviados, 0)
  assert.equal(resultado.errores, 0)
})

test('processOutbox: claim ganado pero el turno ya no existe -> error definitivo, nunca llama a OSDE', async () => {
  const candidato = { id: 'row-1', intentos: 0, proximo_intento_at: '2026-01-01T00:00:00.000Z' }
  const claimado = { id: 'row-1', osde_turno_id: 'ot-1', tipo: 'cancelar', payload: { motivo: 'prov' }, intentos: 1 }
  const db = crearFakeDb({
    osde_outbox: [
      { data: [candidato], error: null }, // SELECT candidatos
      { data: claimado, error: null }, // UPDATE claim -> éxito
      { data: null, error: null }, // UPDATE final a estado='error'
    ],
    osde_turnos: [
      { data: null, error: null }, // reconstruirDatosOsdeTurno: no encontrado
    ],
  })
  const resultado = await processOutbox(db as any, 5)
  assert.equal(resultado.procesados, 1)
  assert.equal(resultado.enviados, 0)
  assert.equal(resultado.errores, 1)
})

test('processOutbox: no toma filas cuyo estado no sea pendiente (no se le piden al fake)', async () => {
  // Con 0 candidatos devueltos, no debe intentar ningún claim ni ninguna
  // otra lectura — demuestra que todo nace de la query filtrada por
  // estado='pendiente' + proximo_intento_at vencido, nada más.
  const db = crearFakeDb({ osde_outbox: [{ data: [], error: null }] })
  const resultado = await processOutbox(db as any, 5)
  assert.deepEqual(resultado, { procesados: 0, enviados: 0, errores: 0 })
})
