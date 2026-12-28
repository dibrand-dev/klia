// Corre con: npx tsx --test src/lib/osde/noshow.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { procesarNoshowDeHoy } from './noshow'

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
    chain.then = (onFulfilled: (v: Respuesta) => unknown, onRejected?: (e: unknown) => unknown) => terminal().then(onFulfilled, onRejected)
    return chain
  }

  return { from: (tabla: string) => crearChain(tabla) }
}

// Hora fija: 2026-12-28 23:00 ART = 2026-12-29 02:00 UTC. El job debe mirar
// el turno de HOY en ART (28/12), no el día UTC.
const AHORA = new Date('2026-12-29T02:00:00.000Z')

test('procesarNoshowDeHoy: sin turnos OSDE vigentes, no hace ninguna otra lectura', async () => {
  const db = crearFakeDb({ osde_turnos: [{ data: [], error: null }] })
  const resultado = await procesarNoshowDeHoy(db as any, AHORA)
  assert.deepEqual(resultado, { candidatos: 0, encolados: 0, errores: 0 })
})

test('procesarNoshowDeHoy: encola noshow para un turno confirmado sin resolver', async () => {
  const db = crearFakeDb({
    osde_turnos: [{ data: [{ id: 'ot-1', turno_id: 't-1' }], error: null }], // activos (no cancelados por OSDE)
    turnos: [{ data: [{ id: 't-1' }], error: null }],
    osde_outbox: [
      { data: null, error: null }, // enqueueOsde: select -> no existe fila previa
      { data: null, error: null }, // enqueueOsde: upsert
    ],
  })
  const resultado = await procesarNoshowDeHoy(db as any, AHORA)
  assert.equal(resultado.candidatos, 1)
  assert.equal(resultado.encolados, 1)
  assert.equal(resultado.errores, 0)
})

test('procesarNoshowDeHoy: un turno ya enviado como presentismo no se vuelve a encolar (idempotente)', async () => {
  const db = crearFakeDb({
    osde_turnos: [{ data: [{ id: 'ot-1', turno_id: 't-1' }], error: null }],
    turnos: [{ data: [{ id: 't-1' }], error: null }],
    osde_outbox: [
      { data: { id: 'row-1', estado: 'enviado' }, error: null }, // enqueueOsde: ya enviado -> no-op, nunca llega a upsert
    ],
  })
  const resultado = await procesarNoshowDeHoy(db as any, AHORA)
  assert.equal(resultado.candidatos, 1)
  assert.equal(resultado.encolados, 1) // enqueueOsde no lanza — cuenta como "procesado", aunque adentro fue no-op
  assert.equal(resultado.errores, 0)
})
