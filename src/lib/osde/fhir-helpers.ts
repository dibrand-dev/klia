import { format } from 'date-fns'
import { toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'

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
