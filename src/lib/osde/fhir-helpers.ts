import { format } from 'date-fns'
import { toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'
import { buildPatientContained, type PatientParseado } from '@/lib/osde/insertarturno-parse'

// Helpers FHIR compartidos entre los endpoints de OSDE — pensados para que
// PractitionerRole y disponibilidades (y lo que venga después) no dupliquen
// la misma construcción de nombre/telecom/timestamp cada uno por su lado.

export function apellidoNombre(apellido: string, nombre: string): string {
  return `${apellido}, ${nombre}`
}

// Mismo shape en todos los `telecom` de estos endpoints: array de
// {system,value}, omitiendo el array entero (no un array vacío) si no hay
// ningún dato — nunca mandar un telecom con value vacío.
export function buildTelecom(datos: { telefono?: string | null; email?: string | null }): { system: string; value: string }[] | undefined {
  const telecom: { system: string; value: string }[] = []
  if (datos.telefono) telecom.push({ system: 'phone', value: datos.telefono })
  if (datos.email) telecom.push({ system: 'email', value: datos.email })
  return telecom.length > 0 ? telecom : undefined
}

// Argentina no tiene horario de verano (offset -03:00 fijo todo el año) —
// por eso alcanza con formatear la hora ART y pegarle el sufijo literal, sin
// necesidad de resolver el offset real como haría `formatInTimeZone`.
export function isoArtConMs(fecha: Date): string {
  return format(toZonedTime(fecha, ARGENTINA_TZ), "yyyy-MM-dd'T'HH:mm:ss.SSS") + '-03:00'
}

export function isoArtSinMs(fecha: Date): string {
  return format(toZonedTime(fecha, ARGENTINA_TZ), "yyyy-MM-dd'T'HH:mm:ss") + '-03:00'
}

// Contained Practitioner/Location compartidos entre disponibilidades e
// insertarturno — mismo shape "prestador directo" en los dos endpoints.

export type DatosPractitionerContained = {
  cuit: string
  nombreCompleto: string
  prefijo: string
  email?: string | null
}

export function buildPractitionerContained(d: DatosPractitionerContained): Record<string, unknown> {
  const telecom = buildTelecom({ email: d.email })
  return {
    resourceType: 'Practitioner',
    id: 'prestador',
    identifier: [{ system: 'http://www.afip.gob.ar/cuit', value: d.cuit }],
    name: [{ text: d.nombreCompleto, prefix: [d.prefijo] }],
    ...(telecom ? { telecom } : {}),
  }
}

export type DatosLocationContained = {
  sucursalId: string
  telefono?: string | null
  email?: string | null
  direccionCompleta: string | null
}

export function buildLocationContained(d: DatosLocationContained): Record<string, unknown> {
  const telecom = buildTelecom({ telefono: d.telefono, email: d.email })
  return {
    resourceType: 'Location',
    id: 'consultorio',
    identifier: [{ system: 'http://osde.com.ar/consultorio', value: d.sucursalId }],
    ...(telecom ? { telecom } : {}),
    address: { text: d.direccionCompleta ?? '' },
  }
}

// Appointment completo — compartido entre insertarturno (status 'booked') y
// cancelarturno (status 'cancelled', con cancelationReason y versionId
// incrementado). `especialidad` es null en cancelarturno: osde_turnos no
// guarda qué specialty code usó la reserva original, así que ese campo no
// se puede reconstruir fielmente sin inventar un valor — se omite entero en
// vez de adivinar (ver nota en insertarturno-parse.ts/cancelarturno route).
export type DatosAppointmentResource = {
  slotId: number
  inicio: string
  fin: string
  createdAt: string
  identifierOsdeUuid: string
  cuit: string
  sucursalId: string
  nombreCompleto: string
  prefijo: string
  emailProfesional: string | null
  direccionCompleta: string | null
  telefonoSede: string | null
  emailSede: string | null
  providerCodigo: string
  patient: PatientParseado
  especialidad: { code: string; nombre: string } | null
  plan: string | null
  planPrefijo: string | null
  planNombre: string | null
  // 'arrived'/'noshow' son de presentismo (Klia→OSDE) — reusan el mismo
  // builder que booked/cancelled, no son estados FHIR de Appointment.status
  // estándar, son los que pide la spec de presentismo de OSDE.
  status: 'booked' | 'cancelled' | 'arrived' | 'noshow'
  versionId: string
  cancelationReason?: { system: string; code: string }
}

export function buildAppointmentResource(d: DatosAppointmentResource): Record<string, unknown> {
  const inicio = new Date(d.inicio)
  const fin = new Date(d.fin)
  const minutesDuration = Math.round((fin.getTime() - inicio.getTime()) / 60000)

  const contained = [
    buildPractitionerContained({ cuit: d.cuit, nombreCompleto: d.nombreCompleto, prefijo: d.prefijo, email: d.emailProfesional }),
    buildLocationContained({ sucursalId: d.sucursalId, telefono: d.telefonoSede, email: d.emailSede, direccionCompleta: d.direccionCompleta }),
    buildPatientContained(d.patient),
  ]

  const extension: Record<string, unknown>[] = [
    ...(d.plan ? [{ url: 'http://osde.com.ar/plan', valueCode: d.plan }] : []),
    ...(d.planPrefijo ? [{ url: 'http://osde.com.ar/planprefijo', valueCode: d.planPrefijo }] : []),
    ...(d.planNombre ? [{ url: 'http://osde.com.ar/plannombre', valueCode: d.planNombre }] : []),
    { url: 'http://osde.com.ar/network-reference', valueReference: { reference: `Organization/${d.providerCodigo}` } },
  ]

  const nombrePaciente = `${d.patient.family}, ${d.patient.given.join(' ')}`

  return {
    resourceType: 'Appointment',
    id: String(d.slotId),
    meta: { versionId: d.versionId, lastUpdated: isoArtConMs(new Date()) },
    identifier: [{ value: d.identifierOsdeUuid }],
    contained,
    status: d.status,
    ...(d.especialidad ? { specialty: [{ coding: [{ code: d.especialidad.code, display: d.especialidad.nombre }] }] } : {}),
    appointmentType: {
      coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' }],
      text: 'Turno Presencial',
    },
    start: isoArtSinMs(inicio),
    end: isoArtSinMs(fin),
    minutesDuration,
    created: isoArtSinMs(new Date(d.createdAt)),
    participant: [
      { actor: { reference: '#prestador', display: d.nombreCompleto }, status: 'needs-action' },
      { actor: { reference: '#consultorio', display: d.direccionCompleta ?? '' }, status: 'needs-action' },
      { actor: { reference: '#paciente', display: nombrePaciente }, status: 'needs-action' },
    ],
    ...(d.cancelationReason ? { cancelationReason: { coding: [d.cancelationReason] } } : {}),
    extension,
  }
}
