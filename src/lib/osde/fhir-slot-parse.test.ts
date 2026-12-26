// Corre con: npx tsx --test src/lib/osde/fhir-slot-parse.test.ts
//
// Nota: el pedido original decía "vitest, patrón existente" — pero vitest
// no es una dependencia de este repo (chequeado en package.json) y el
// patrón que SÍ existe en src/lib/osde/*.test.ts es node:test vía tsx. Se
// sigue ese patrón real en vez de agregar una dependencia nueva no pedida
// explícitamente.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseParametrosSlot, construirBundleSlot, construirFullUrl, buildFhirSlotOperationOutcome } from './fhir-slot-parse'

const SUCURSAL = '22222222-2222-2222-2222-222222222222'
const CUIT = '20304050607'

function paramsBusquedaValidos(extra: Record<string, string> = {}): URLSearchParams {
  const p = new URLSearchParams({
    'schedule.actor:Location.identifier': SUCURSAL,
    'schedule.actor:Location.organization.identifier': CUIT,
    'schedule.actor:Practitioner.identifier': CUIT,
    status: 'free',
    _count: '10',
    ...extra,
  })
  p.append('start', 'ge2026-03-30T08:00:00.000-03:00')
  p.append('start', 'le2026-03-31T20:00:00.000-03:00')
  return p
}

// ---------------------------------------------------------------------
// parseParametrosSlot
// ---------------------------------------------------------------------

test('parseParametrosSlot: búsqueda válida con start ge/le', () => {
  const r = parseParametrosSlot(paramsBusquedaValidos())
  assert.equal(r.ok, true)
  if (!r.ok || r.datos.modo !== 'busqueda') return
  assert.equal(r.datos.sucursalId, SUCURSAL)
  assert.equal(r.datos.cuit, CUIT)
  assert.equal(r.datos.startDesde, '2026-03-30T08:00:00.000-03:00')
  assert.equal(r.datos.startDesdeOperador, 'gte')
  assert.equal(r.datos.startHasta, '2026-03-31T20:00:00.000-03:00')
  assert.equal(r.datos.startHastaOperador, 'lte')
  assert.equal(r.datos.count, 10)
  assert.equal(r.datos.offset, 0)
})

test('parseParametrosSlot: acepta gt/lt en vez de ge/le', () => {
  const p = new URLSearchParams({
    'schedule.actor:Location.identifier': SUCURSAL,
    'schedule.actor:Location.organization.identifier': CUIT,
    'schedule.actor:Practitioner.identifier': CUIT,
    status: 'free',
    _count: '10',
  })
  p.append('start', 'gt2026-03-30T08:00:00.000-03:00')
  p.append('start', 'lt2026-03-31T20:00:00.000-03:00')
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, true)
  if (!r.ok || r.datos.modo !== 'busqueda') return
  assert.equal(r.datos.startDesdeOperador, 'gt')
  assert.equal(r.datos.startHastaOperador, 'lt')
})

test('parseParametrosSlot: acepta el alias schedule.actor:Organization.identifier', () => {
  const p = paramsBusquedaValidos()
  p.delete('schedule.actor:Location.organization.identifier')
  p.set('schedule.actor:Organization.identifier', CUIT)
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, true)
})

test('parseParametrosSlot: _offset por defecto es 0', () => {
  const r = parseParametrosSlot(paramsBusquedaValidos())
  assert.equal(r.ok, true)
  if (!r.ok || r.datos.modo !== 'busqueda') return
  assert.equal(r.datos.offset, 0)
})

test('parseParametrosSlot: _offset explícito se respeta', () => {
  const r = parseParametrosSlot(paramsBusquedaValidos({ _offset: '40' }))
  assert.equal(r.ok, true)
  if (!r.ok || r.datos.modo !== 'busqueda') return
  assert.equal(r.datos.offset, 40)
})

test('parseParametrosSlot: falta un parámetro obligatorio → error con el nombre', () => {
  const p = paramsBusquedaValidos()
  p.delete('schedule.actor:Location.identifier')
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, false)
  if (r.ok) return
  assert.match(r.mensaje, /schedule\.actor:Location\.identifier/)
  assert.match(r.mensaje, /es obligatorio\. $/) // el espacio final es de la spec
})

test('parseParametrosSlot: falta status → error', () => {
  const p = paramsBusquedaValidos()
  p.delete('status')
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, false)
})

test('parseParametrosSlot: falta _count → error', () => {
  const p = paramsBusquedaValidos()
  p.delete('_count')
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, false)
})

test('parseParametrosSlot: falta start (ge/gt) → error', () => {
  const p = new URLSearchParams({
    'schedule.actor:Location.identifier': SUCURSAL,
    'schedule.actor:Location.organization.identifier': CUIT,
    'schedule.actor:Practitioner.identifier': CUIT,
    status: 'free',
    _count: '10',
  })
  p.append('start', 'le2026-03-31T20:00:00.000-03:00')
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, false)
})

test('parseParametrosSlot: modo _id — obligatorios los 3 identifiers, start/status/_count ignorados', () => {
  const p = new URLSearchParams({
    'schedule.actor:Location.identifier': SUCURSAL,
    'schedule.actor:Location.organization.identifier': CUIT,
    'schedule.actor:Practitioner.identifier': CUIT,
    _id: '35889',
  })
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, true)
  if (!r.ok || r.datos.modo !== 'por_id') return
  assert.equal(r.datos.id, 35889)
})

test('parseParametrosSlot: modo _id — no numérico → error', () => {
  const p = new URLSearchParams({
    'schedule.actor:Location.identifier': SUCURSAL,
    'schedule.actor:Location.organization.identifier': CUIT,
    'schedule.actor:Practitioner.identifier': CUIT,
    _id: 'abc',
  })
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, false)
  if (r.ok) return
  assert.match(r.mensaje, /_id.*numérico/)
})

test('parseParametrosSlot: modo _id — igual exige los 3 identifiers', () => {
  const p = new URLSearchParams({ _id: '35889' })
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, false)
})

test('parseParametrosSlot: _include:iterate — acepta 0 a 3, ignora valores desconocidos', () => {
  const p = paramsBusquedaValidos()
  p.append('_include:iterate', 'Slot:schedule')
  p.append('_include:iterate', 'Schedule:actor:Practitioner')
  p.append('_include:iterate', 'algo-desconocido')
  const r = parseParametrosSlot(p)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.deepEqual(r.datos.includes, ['Slot:schedule', 'Schedule:actor:Practitioner'])
})

// ---------------------------------------------------------------------
// buildFhirSlotOperationOutcome — shape exacto, sin "id" y severity "fatal"
// ---------------------------------------------------------------------

test('buildFhirSlotOperationOutcome: shape exacto de la spec', () => {
  const o = buildFhirSlotOperationOutcome("Parámetro 'x' es obligatorio. ")
  assert.deepEqual(o, {
    resourceType: 'OperationOutcome',
    issue: [{ severity: 'fatal', code: 'not-found', details: { text: "Parámetro 'x' es obligatorio. " } }],
  })
})

// ---------------------------------------------------------------------
// construirFullUrl
// ---------------------------------------------------------------------

test('construirFullUrl: sin includes no agrega query string', () => {
  assert.equal(construirFullUrl('/api/osde/fhir/Slot', '/35889', []), '/api/osde/fhir/Slot/35889')
})

test('construirFullUrl: con includes los refleja tal cual', () => {
  assert.equal(
    construirFullUrl('/api/osde/fhir/Slot', '/35889', ['Slot:schedule', 'Schedule:actor:Location']),
    '/api/osde/fhir/Slot/35889?_include:iterate=Slot%3Aschedule&_include:iterate=Schedule%3Aactor%3ALocation',
  )
})

// ---------------------------------------------------------------------
// construirBundleSlot
// ---------------------------------------------------------------------

const ISO_MS = (d: Date) => d.toISOString()

function slotDeEjemplo(id: number, inicio: string, fin: string) {
  return { id, inicio, fin, scheduleId: 'prof-suc', serviceCategory: [], specialty: [] }
}

test('construirBundleSlot: sin resultados → total 0, sin entry, sin next', () => {
  const b = construirBundleSlot({
    pathname: '/api/osde/fhir/Slot',
    originalSearchParams: new URLSearchParams({ a: '1' }),
    slots: [],
    hayMasPaginas: false,
    offset: 0,
    count: 10,
    includes: [],
    scheduleResource: null,
    practitionerResource: null,
    locationResource: null,
    ahoraIso: '2026-01-01T00:00:00.000-03:00',
    isoConMs: ISO_MS,
  })
  assert.equal(b.total, 0)
  assert.equal('entry' in b, false)
  assert.deepEqual(b.link, [{ relation: 'self', url: '/api/osde/fhir/Slot?a=1' }])
})

test('construirBundleSlot: con resultados y sin más páginas → sin link next', () => {
  const b = construirBundleSlot({
    pathname: '/api/osde/fhir/Slot',
    originalSearchParams: new URLSearchParams({ _offset: '0', _count: '10' }),
    slots: [slotDeEjemplo(1, '2026-03-30T11:00:00.000Z', '2026-03-30T11:30:00.000Z')],
    hayMasPaginas: false,
    offset: 0,
    count: 10,
    includes: [],
    scheduleResource: null,
    practitionerResource: null,
    locationResource: null,
    ahoraIso: '2026-01-01T00:00:00.000-03:00',
    isoConMs: ISO_MS,
  })
  assert.equal(b.total, 1)
  assert.equal((b.link as unknown[]).length, 1)
})

test('construirBundleSlot: con más páginas → link next con el offset siguiente', () => {
  const b = construirBundleSlot({
    pathname: '/api/osde/fhir/Slot',
    originalSearchParams: new URLSearchParams({ _offset: '0', _count: '2' }),
    slots: [slotDeEjemplo(1, '2026-03-30T11:00:00.000Z', '2026-03-30T11:30:00.000Z')],
    hayMasPaginas: true,
    offset: 0,
    count: 2,
    includes: [],
    scheduleResource: null,
    practitionerResource: null,
    locationResource: null,
    ahoraIso: '2026-01-01T00:00:00.000-03:00',
    isoConMs: ISO_MS,
  })
  const link = b.link as Array<{ relation: string; url: string }>
  assert.equal(link.length, 2)
  assert.equal(link[1].relation, 'next')
  assert.match(link[1].url, /_offset=2/)
})

test('construirBundleSlot: incluye los resources de _include:iterate pedidos', () => {
  const schedule = { id: 'prof-suc', resourceType: 'Schedule' }
  const practitioner = { id: CUIT, resourceType: 'Practitioner' }
  const b = construirBundleSlot({
    pathname: '/api/osde/fhir/Slot',
    originalSearchParams: new URLSearchParams(),
    slots: [slotDeEjemplo(1, '2026-03-30T11:00:00.000Z', '2026-03-30T11:30:00.000Z')],
    hayMasPaginas: false,
    offset: 0,
    count: 10,
    includes: ['Slot:schedule', 'Schedule:actor:Practitioner'],
    scheduleResource: schedule,
    practitionerResource: practitioner,
    locationResource: null,
    ahoraIso: '2026-01-01T00:00:00.000-03:00',
    isoConMs: ISO_MS,
  })
  const entry = b.entry as Array<{ resource: Record<string, unknown>; search: { mode: string } }>
  assert.equal(entry.length, 3) // 1 Slot + Schedule + Practitioner
  assert.equal(entry[0].search.mode, 'match')
  assert.equal(entry[1].resource.resourceType, 'Schedule')
  assert.equal(entry[1].search.mode, 'include')
  assert.equal(entry[2].resource.resourceType, 'Practitioner')
})

test('construirBundleSlot: includes pedidos se devuelven aunque no haya slots', () => {
  const location = { id: SUCURSAL, resourceType: 'Location' }
  const b = construirBundleSlot({
    pathname: '/api/osde/fhir/Slot',
    originalSearchParams: new URLSearchParams(),
    slots: [],
    hayMasPaginas: false,
    offset: 0,
    count: 10,
    includes: ['Schedule:actor:Location'],
    scheduleResource: null,
    practitionerResource: null,
    locationResource: location,
    ahoraIso: '2026-01-01T00:00:00.000-03:00',
    isoConMs: ISO_MS,
  })
  assert.equal(b.total, 0)
  const entry = b.entry as Array<{ resource: Record<string, unknown> }>
  assert.equal(entry.length, 1)
  assert.equal(entry[0].resource.resourceType, 'Location')
})
