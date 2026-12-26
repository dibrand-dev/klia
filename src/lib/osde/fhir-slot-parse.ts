// Parseo puro de parámetros y armado del Bundle de GET /fhir/Slot — sin
// Supabase ni Next.js, para poder testear con node:test. El handler
// (fhir-slot-handler.ts) hace la orquestación de DB; este módulo solo
// entiende la query string y arma el JSON de salida a partir de datos ya
// resueltos.

import { CUIT_RE, UUID_RE } from '@/lib/osde/insertarturno-parse'

export { CUIT_RE, UUID_RE }

// yyyy-MM-dd'T'HH:mm:ss.SSSXXX — con milisegundos y offset explícito (spec:
// "2026-03-30T08:00:00.000-03:00"). Se admite también "Z".
const FORMATO_FECHA_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:Z|[+-]\d{2}:\d{2})$/

const VALORES_INCLUDE_VALIDOS = new Set(['Slot:schedule', 'Schedule:actor:Practitioner', 'Schedule:actor:Location'])

// Shape exacto que pide ESTE endpoint — distinto del `operationOutcome()`
// que ya usan PractitionerRole/disponibilidades/insertarturno/cancelarturno
// (ese tiene `id` y `code:'structure'|'invalid'`; este no tiene `id` y usa
// `severity:'fatal'`/`code:'not-found'`). No se reusa el helper común
// porque acá el shape real es otro, no una variación de estilo.
export function buildFhirSlotOperationOutcome(text: string): Record<string, unknown> {
  return {
    resourceType: 'OperationOutcome',
    issue: [{ severity: 'fatal', code: 'not-found', details: { text } }],
  }
}

export type ParametrosSlotBusqueda = {
  modo: 'busqueda'
  sucursalId: string
  cuit: string
  cuitPractitioner: string
  startDesde: string
  startDesdeOperador: 'gte' | 'gt'
  startHasta: string
  startHastaOperador: 'lte' | 'lt'
  count: number
  offset: number
  includes: string[]
}

export type ParametrosSlotPorId = {
  modo: 'por_id'
  sucursalId: string
  cuit: string
  cuitPractitioner: string
  id: number
  includes: string[]
}

export type ParametrosSlot = ParametrosSlotBusqueda | ParametrosSlotPorId
export type ResultadoParseoSlot = { ok: true; datos: ParametrosSlot } | { ok: false; mensaje: string }

function obligatorioFaltante(nombre: string): string {
  // Ojo: el espacio final es tal como lo escribe la spec, no un typo mío.
  return `Parámetro '${nombre}' es obligatorio. `
}

function parseIncludes(searchParams: URLSearchParams): string[] {
  return searchParams.getAll('_include:iterate').filter((v) => VALORES_INCLUDE_VALIDOS.has(v))
}

// _id obligatorio: las tres identidades (sede, organización, prestador)
// siguen siendo obligatorias; start/status/_count/_offset se ignoran.
function parseModoPorId(searchParams: URLSearchParams, idRaw: string): ResultadoParseoSlot {
  const sucursalId = searchParams.get('schedule.actor:Location.identifier')
  if (!sucursalId) return { ok: false, mensaje: obligatorioFaltante('schedule.actor:Location.identifier') }

  const cuit = searchParams.get('schedule.actor:Location.organization.identifier') ?? searchParams.get('schedule.actor:Organization.identifier')
  if (!cuit) return { ok: false, mensaje: obligatorioFaltante('schedule.actor:Location.organization.identifier') }

  const cuitPractitioner = searchParams.get('schedule.actor:Practitioner.identifier')
  if (!cuitPractitioner) return { ok: false, mensaje: obligatorioFaltante('schedule.actor:Practitioner.identifier') }

  if (!/^\d+$/.test(idRaw)) return { ok: false, mensaje: "Parámetro '_id' debe ser numérico." }
  const id = Number(idRaw)
  if (!Number.isSafeInteger(id)) return { ok: false, mensaje: "Parámetro '_id' debe ser numérico." }

  return {
    ok: true,
    datos: { modo: 'por_id', sucursalId, cuit, cuitPractitioner, id, includes: parseIncludes(searchParams) },
  }
}

function parsePrefijoFecha(valor: string): { prefijo: 'ge' | 'gt' | 'le' | 'lt'; fecha: string } | null {
  for (const prefijo of ['ge', 'gt', 'le', 'lt'] as const) {
    if (valor.startsWith(prefijo)) return { prefijo, fecha: valor.slice(2) }
  }
  return null
}

export function parseParametrosSlot(searchParams: URLSearchParams): ResultadoParseoSlot {
  const idRaw = searchParams.get('_id')
  if (idRaw !== null) return parseModoPorId(searchParams, idRaw)

  const sucursalId = searchParams.get('schedule.actor:Location.identifier')
  if (!sucursalId) return { ok: false, mensaje: obligatorioFaltante('schedule.actor:Location.identifier') }

  const cuit = searchParams.get('schedule.actor:Location.organization.identifier') ?? searchParams.get('schedule.actor:Organization.identifier')
  if (!cuit) return { ok: false, mensaje: obligatorioFaltante('schedule.actor:Location.organization.identifier') }

  const cuitPractitioner = searchParams.get('schedule.actor:Practitioner.identifier')
  if (!cuitPractitioner) return { ok: false, mensaje: obligatorioFaltante('schedule.actor:Practitioner.identifier') }

  const startValues = searchParams.getAll('start')
  const desdeRaw = startValues.map(parsePrefijoFecha).find((p) => p?.prefijo === 'ge' || p?.prefijo === 'gt')
  const hastaRaw = startValues.map(parsePrefijoFecha).find((p) => p?.prefijo === 'le' || p?.prefijo === 'lt')
  if (!desdeRaw) return { ok: false, mensaje: obligatorioFaltante('start') }
  if (!hastaRaw) return { ok: false, mensaje: obligatorioFaltante('start') }
  if (!FORMATO_FECHA_RE.test(desdeRaw.fecha) || !FORMATO_FECHA_RE.test(hastaRaw.fecha)) {
    return { ok: false, mensaje: "Parámetro 'start' debe tener el formato yyyy-MM-dd'T'HH:mm:ss.SSSXXX." }
  }

  const status = searchParams.get('status')
  if (!status) return { ok: false, mensaje: obligatorioFaltante('status') }

  const countRaw = searchParams.get('_count')
  if (!countRaw) return { ok: false, mensaje: obligatorioFaltante('_count') }
  const count = Number(countRaw)
  if (!Number.isInteger(count) || count <= 0) return { ok: false, mensaje: "Parámetro '_count' debe ser numérico." }

  const offsetRaw = searchParams.get('_offset')
  let offset = 0
  if (offsetRaw !== null) {
    const parsedOffset = Number(offsetRaw)
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
      return { ok: false, mensaje: "Parámetro '_offset' debe ser numérico." }
    }
    offset = parsedOffset
  }

  return {
    ok: true,
    datos: {
      modo: 'busqueda',
      sucursalId,
      cuit,
      cuitPractitioner,
      startDesde: desdeRaw.fecha,
      startDesdeOperador: desdeRaw.prefijo === 'ge' ? 'gte' : 'gt',
      startHasta: hastaRaw.fecha,
      startHastaOperador: hastaRaw.prefijo === 'le' ? 'lte' : 'lt',
      count,
      offset,
      includes: parseIncludes(searchParams),
    },
  }
}

// --------------------------------------------------------------------
// fullUrl / link — siempre relativos (sin origin), con los
// _include:iterate pedidos reflejados tal cual.
// --------------------------------------------------------------------

// `pathname` es el path real de la request (ej. "/api/osde/fhir/Slot" o
// ".../fhir/r4/Slot") — no el "/fhir/Slot" literal de los ejemplos de la
// spec, que asume un mount point distinto al nuestro (ver pendientes).
export function construirFullUrl(pathname: string, suffix: string, includes: string[]): string {
  const qs = includes.map((i) => `_include:iterate=${encodeURIComponent(i)}`).join('&')
  return qs ? `${pathname}${suffix}?${qs}` : `${pathname}${suffix}`
}

// --------------------------------------------------------------------
// Armado del Bundle — puro: recibe los slots ya resueltos de esta página
// (sin el "+1" de detección de siguiente página) y los recursos de los
// includes ya construidos (o null si no se pidieron / no aplican).
// --------------------------------------------------------------------

export type SlotParaBundle = {
  id: number
  inicio: string
  fin: string
  scheduleId: string
  serviceCategory: Array<{ coding: Array<{ system: string; code: string }> }>
  specialty: Array<{ coding: Array<{ system: string; code: string }> }>
}

export function construirBundleSlot(params: {
  pathname: string
  originalSearchParams: URLSearchParams
  slots: SlotParaBundle[]
  hayMasPaginas: boolean
  offset: number
  count: number
  includes: string[]
  scheduleResource: Record<string, unknown> | null
  practitionerResource: Record<string, unknown> | null
  locationResource: Record<string, unknown> | null
  ahoraIso: string
  isoConMs: (fecha: Date) => string
}): Record<string, unknown> {
  const { pathname, originalSearchParams, slots, hayMasPaginas, offset, count, includes, scheduleResource, practitionerResource, locationResource, isoConMs } = params

  const selfUrl = `${pathname}?${originalSearchParams.toString()}`
  const link: Array<{ relation: string; url: string }> = [{ relation: 'self', url: selfUrl }]
  if (hayMasPaginas) {
    const nextParams = new URLSearchParams(originalSearchParams)
    nextParams.set('_offset', String(offset + count))
    link.push({ relation: 'next', url: `${pathname}?${nextParams.toString()}` })
  }

  const entry: Array<Record<string, unknown>> = slots.map((slot) => ({
    fullUrl: construirFullUrl(pathname, `/${slot.id}`, includes),
    resource: {
      resourceType: 'Slot',
      id: String(slot.id),
      identifier: [{ value: String(slot.id) }],
      serviceCategory: slot.serviceCategory,
      specialty: slot.specialty,
      appointmentType: {
        coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' }],
        text: 'Turno Presencial',
      },
      schedule: { reference: `Schedule/${slot.scheduleId}` },
      status: 'free',
      start: isoConMs(new Date(slot.inicio)),
      end: isoConMs(new Date(slot.fin)),
    },
    search: { mode: 'match' },
  }))

  if (includes.includes('Slot:schedule') && scheduleResource) {
    entry.push({ fullUrl: construirFullUrl(pathname, `/Schedule/${scheduleResource.id}`, includes), resource: scheduleResource, search: { mode: 'include' } })
  }
  if (includes.includes('Schedule:actor:Practitioner') && practitionerResource) {
    entry.push({ fullUrl: construirFullUrl(pathname, `/Practitioner/${practitionerResource.id}`, includes), resource: practitionerResource, search: { mode: 'include' } })
  }
  if (includes.includes('Schedule:actor:Location') && locationResource) {
    entry.push({ fullUrl: construirFullUrl(pathname, `/Location/${locationResource.id}`, includes), resource: locationResource, search: { mode: 'include' } })
  }

  return {
    resourceType: 'Bundle',
    meta: { versionId: '1', lastUpdated: params.ahoraIso },
    type: 'searchset',
    total: slots.length,
    link,
    ...(entry.length > 0 ? { entry } : {}),
  }
}
