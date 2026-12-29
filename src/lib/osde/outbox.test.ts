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
  // Guarda el objeto de cada .update()/.upsert() por tabla, en orden — para
  // poder verificar qué se escribió realmente (ej. ultimo_error) sin tener
  // que modelar una base de datos de verdad.
  const llamadasEscritura: Record<string, Array<Record<string, unknown>>> = {}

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
    for (const metodo of ['eq', 'lte', 'gte', 'in', 'is', 'order', 'select']) {
      chain[metodo] = () => chain
    }
    chain.update = (obj: Record<string, unknown>) => {
      ;(llamadasEscritura[tabla] ??= []).push(obj)
      return chain
    }
    chain.upsert = (obj: Record<string, unknown>) => {
      ;(llamadasEscritura[tabla] ??= []).push(obj)
      return terminal()
    }
    chain.limit = terminal
    chain.maybeSingle = terminal
    chain.single = terminal
    // Para que `await db.from(x).update(...).eq(...)` funcione sin un
    // `.select()/.maybeSingle()` final — el chain mismo es "thenable".
    chain.then = (onFulfilled: (v: Respuesta) => unknown, onRejected?: (e: unknown) => unknown) => terminal().then(onFulfilled, onRejected)
    return chain
  }

  return { from: (tabla: string) => crearChain(tabla), _llamadasEscritura: llamadasEscritura }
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

test('processOutbox: login a OSDE imposible (falta OSDE_BASE_URL) -> guarda el mensaje, la fila sigue pendiente', async (t) => {
  // Reconstrucción completa (osde_turnos->...->pacientes) para que
  // enviarUnaFila llegue hasta el punto de llamar a osdeCancelar — ahí es
  // donde antes se perdía el error sin dejar rastro, porque llamarOsde()
  // tira apenas falta una env var de OSDE (getEnvVar en client.ts), antes
  // de hacer ningún fetch real.
  const ENV_KEYS = ['OSDE_BASE_URL', 'OSDE_CLIENT_ID', 'OSDE_CLIENT_SECRET', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const
  const envOriginal = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  delete process.env.OSDE_BASE_URL // la env var que falta en este escenario
  process.env.OSDE_CLIENT_ID = 'test-client-id'
  process.env.OSDE_CLIENT_SECRET = 'test-client-secret'
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake-supabase.test'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role-key'
  const fetchOriginal = global.fetch
  // getOsdeConfig() (para providerCodigo, usado dentro de
  // reconstruirDatosOsdeTurno) pega contra Supabase por su propio
  // serviceClient() real, no por el db fake — se intercepta acá.
  global.fetch = (async (url: string) => {
    if (String(url).includes('/rest/v1/configuracion')) {
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    throw new Error(`fetch inesperado a ${url}`)
  }) as typeof fetch
  t.after(() => {
    for (const k of ENV_KEYS) {
      if (envOriginal[k] === undefined) delete process.env[k]
      else process.env[k] = envOriginal[k]
    }
    global.fetch = fetchOriginal
  })

  const candidato = { id: 'row-1', intentos: 0, proximo_intento_at: '2026-01-01T00:00:00.000Z' }
  const claimado = { id: 'row-1', osde_turno_id: 'ot-1', tipo: 'cancelar', payload: { motivo: 'prov' }, intentos: 1 }
  const db = crearFakeDb({
    osde_outbox: [
      { data: [candidato], error: null }, // SELECT candidatos
      { data: claimado, error: null }, // UPDATE claim -> éxito
      { data: null, error: null }, // UPDATE del catch de processOutbox, guardando ultimo_error
    ],
    osde_turnos: [
      {
        data: {
          id: 'ot-1',
          osde_uuid: '11111111-1111-1111-1111-111111111111',
          profesional_id: 'prof-1',
          turno_id: 't-1',
          slot_id: 1,
          numero_socio: '123',
          plan_prefijo: 'AB',
          plan_codigo: null,
          cancelado_at: null,
          motivo_cancelacion: null,
        },
        error: null,
      },
    ],
    osde_slots: [
      {
        data: { id: 1, sucursal_id: 'suc-1', inicio: '2026-01-01T10:00:00Z', fin: '2026-01-01T10:30:00Z', modalidad: 'presencial', estado: 'ocupado', created_at: '2026-01-01T00:00:00Z' },
        error: null,
      },
    ],
    turnos: [{ data: { id: 't-1', paciente_id: 'pac-1', estado: 'confirmado' }, error: null }],
    osde_profesionales: [{ data: { cuit: '20111111111', prefijo: 'KL' }, error: null }],
    profiles: [{ data: { nombre: 'Ana', apellido: 'Gomez', email: 'ana@klia.com.ar' }, error: null }],
    sucursales: [{ data: { direccion: 'Calle Falsa 123' }, error: null }],
    osde_sucursales: [{ data: { telefono: '1234', email: 'sede@klia.com.ar' }, error: null }],
    pacientes: [
      {
        data: { nombre: 'Juan', apellido: 'Perez', dni: '30111111', tipo_documento: 'DNI', sexo: 'M', fecha_nacimiento: '1990-01-01', email: 'juan@x.com', telefono: '555' },
        error: null,
      },
    ],
  })

  const resultado = await processOutbox(db as any, 5)
  assert.equal(resultado.procesados, 1)
  assert.equal(resultado.enviados, 0)
  assert.equal(resultado.errores, 1)

  const escrituras = (db as any)._llamadasEscritura.osde_outbox as Array<Record<string, unknown>>
  const ultimaEscritura = escrituras[escrituras.length - 1]
  assert.match(String(ultimaEscritura.ultimo_error), /Falta la variable de entorno OSDE_BASE_URL/)
  // intentos=1 < outboxMaxIntentos=5 -> sigue 'pendiente' (no se le pisa el
  // estado), el backoff ya quedó empujado por el claim.
  assert.equal(ultimaEscritura.estado, undefined)
})
