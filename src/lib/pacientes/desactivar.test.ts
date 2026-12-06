// Corre con: npx tsx --test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { desactivarPaciente } from './desactivar'

type Resultado = { error?: { message: string } | null; data?: unknown }

// Fake mínimo y encadenable (.eq/.not/.in/.gte/.update/.delete/.select
// devuelven el mismo objeto, que es "thenable" — await lo resuelve al
// resultado configurado para esa tabla) — no hace falta un mock real de
// supabase-js para esta función, que solo encadena filtros simples.
function crearSupabaseFake(config: {
  pacientes?: Resultado
  turnos_recurrentes?: Resultado
  turnos?: Resultado
  rpc?: Resultado
}) {
  const llamadas: { tabla: string; op: string }[] = []

  function builder(tabla: string, resultado: Resultado) {
    const self = {
      update: (_v: unknown) => { llamadas.push({ tabla, op: 'update' }); return self },
      delete: () => { llamadas.push({ tabla, op: 'delete' }); return self },
      eq: () => self,
      not: () => self,
      in: () => self,
      gte: () => self,
      select: () => self,
      then: (resolve: (v: Resultado) => void) => resolve(resultado ?? { error: null, data: [] }),
    }
    return self
  }

  const fake = {
    from(tabla: 'pacientes' | 'turnos_recurrentes' | 'turnos') {
      return builder(tabla, config[tabla] ?? { error: null, data: [] })
    },
    rpc(nombre: string, _args: unknown) {
      llamadas.push({ tabla: 'rpc', op: nombre })
      return Promise.resolve(config.rpc ?? { error: null })
    },
  }

  return { fake: fake as unknown as SupabaseClient<Database>, llamadas }
}

function montarFetchFalso() {
  const llamadas: Array<{ url: string; body: unknown }> = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    llamadas.push({ url, body: init?.body ? JSON.parse(init.body as string) : null })
    return new Response(JSON.stringify({ ok: true }))
  }) as typeof fetch
  return { llamadas, restaurar: () => { globalThis.fetch = original } }
}

test('éxito: desactiva, da de baja series, borra turnos y dispara la limpieza de Calendar con los event_id reales', async () => {
  const { fake } = crearSupabaseFake({
    turnos: { error: null, data: [{ google_event_id: 'evt1' }, { google_event_id: 'evt2' }, { google_event_id: null }] },
  })
  const { llamadas: fetchLlamadas, restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', false)
    assert.deepEqual(resultado, { ok: true })
    assert.equal(fetchLlamadas.length, 1)
    assert.equal(fetchLlamadas[0].url, '/api/google-calendar/sync')
    assert.deepEqual(fetchLlamadas[0].body, { google_event_ids: ['evt1', 'evt2'], action: 'delete' })
  } finally {
    restaurar()
  }
})

test('falla en el paso "paciente": corta ahí, no intenta series ni turnos', async () => {
  const { fake, llamadas } = crearSupabaseFake({
    pacientes: { error: { message: 'permission denied' } },
  })
  const { llamadas: fetchLlamadas, restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', false)
    assert.deepEqual(resultado, { ok: false, paso: 'paciente', error: 'permission denied' })
    assert.deepEqual(llamadas.map((l) => l.tabla), ['pacientes'])
    assert.equal(fetchLlamadas.length, 0)
  } finally {
    restaurar()
  }
})

test('falla en el paso "series": corta ahí, no llega a borrar turnos', async () => {
  const { fake, llamadas } = crearSupabaseFake({
    turnos_recurrentes: { error: { message: 'timeout' } },
  })
  const { llamadas: fetchLlamadas, restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', false)
    assert.deepEqual(resultado, { ok: false, paso: 'series', error: 'timeout' })
    assert.deepEqual(llamadas.map((l) => l.tabla), ['pacientes', 'turnos_recurrentes'])
    assert.equal(fetchLlamadas.length, 0)
  } finally {
    restaurar()
  }
})

test('falla en el paso "turnos": no dispara la limpieza de Calendar', async () => {
  const { fake, llamadas } = crearSupabaseFake({
    turnos: { error: { message: 'constraint violation' } },
  })
  const { llamadas: fetchLlamadas, restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', false)
    assert.deepEqual(resultado, { ok: false, paso: 'turnos', error: 'constraint violation' })
    assert.deepEqual(llamadas.map((l) => l.tabla), ['pacientes', 'turnos_recurrentes', 'turnos'])
    assert.equal(fetchLlamadas.length, 0)
  } finally {
    restaurar()
  }
})

test('sin series activas: el UPDATE de turnos_recurrentes no afecta filas pero no es un error, sigue a turnos', async () => {
  const { fake } = crearSupabaseFake({
    turnos_recurrentes: { error: null, data: [] },
    turnos: { error: null, data: [] },
  })
  const { llamadas: fetchLlamadas, restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', false)
    assert.deepEqual(resultado, { ok: true })
    assert.equal(fetchLlamadas.length, 0)
  } finally {
    restaurar()
  }
})

test('turnos borrados sin google_event_id (turnos sueltos o nunca sincronizados): no dispara fetch a Calendar', async () => {
  const { fake } = crearSupabaseFake({
    turnos: { error: null, data: [{ google_event_id: null }, { google_event_id: null }] },
  })
  const { llamadas: fetchLlamadas, restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', false)
    assert.deepEqual(resultado, { ok: true })
    assert.equal(fetchLlamadas.length, 0)
  } finally {
    restaurar()
  }
})

test('colaboradora: el paso "paciente" pasa por la RPC actualizar_paciente_colaborador, no por un UPDATE directo', async () => {
  const { fake, llamadas } = crearSupabaseFake({})
  const { restaurar } = montarFetchFalso()
  try {
    const resultado = await desactivarPaciente(fake, 'pac-1', true)
    assert.deepEqual(resultado, { ok: true })
    assert.equal(llamadas.some((l) => l.tabla === 'rpc' && l.op === 'actualizar_paciente_colaborador'), true)
    assert.equal(llamadas.some((l) => l.tabla === 'pacientes'), false)
  } finally {
    restaurar()
  }
})
