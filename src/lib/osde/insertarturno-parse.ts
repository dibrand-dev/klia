// Parseo y validación puros del PUT de insertarturno — sin Supabase ni
// Next.js, para poder testear con node:test sin mocks pesados. La ruta
// (route.ts) hace la orquestación de DB; este módulo solo entiende el JSON
// de entrada y arma los recursos FHIR que dependen únicamente de él.

import { parseISO, isValid, format } from 'date-fns'

export const CUIT_RE = /^\d{11}$/
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type GenderOsde = 'male' | 'female' | 'other' | 'unknown'
export type TipoDocumentoOsde = 'dni' | 'lc-le' | 'ci' | 'pasaporte' | 'varios'

export type DocumentoPaciente = { tipoOsde: TipoDocumentoOsde; valor: string }

export type PatientParseado = {
  ic: string | null
  numeroSocio: string
  documento: DocumentoPaciente
  planPrefijo: string | null
  planNombre: string | null
  plan: string | null
  family: string
  given: string[]
  telecomEmail: string | null
  telecomTelefono: string | null
  gender: GenderOsde
  birthDate: string
  contactNumeroSocio: string | null
}

export type AppointmentParseado = {
  identifierOsdeUuid: string
  cuit: string
  sucursalId: string
  patient: PatientParseado
  specialtyCode: string | null
  appointmentTypeCode: string | null
  start: string
  end: string
  minutesDuration: number | null
  planPrefijo: string | null
  planNombre: string | null
  plan: string | null
}

export type ResultadoParseoAppointment = { ok: true; datos: AppointmentParseado } | { ok: false; mensaje: string }

// -----------------------------------------------------------------------
// Helpers de bajo nivel sobre JSON sin tipar
// -----------------------------------------------------------------------

function asObjeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null
}

function textoIdentifier(lista: unknown, system: string): string | null {
  if (!Array.isArray(lista)) return null
  for (const item of lista) {
    const obj = asObjeto(item)
    if (obj?.system === system && typeof obj.value === 'string' && obj.value) return obj.value
  }
  return null
}

function extensionValueCode(lista: unknown, url: string): string | null {
  if (!Array.isArray(lista)) return null
  for (const item of lista) {
    const obj = asObjeto(item)
    if (obj?.url === url && typeof obj.valueCode === 'string' && obj.valueCode) return obj.valueCode
  }
  return null
}

const RE_TIPO_DOC = /^http:\/\/www\.osde\.com\.ar\/tipodocumento\/(dni|lc-le|ci|pasaporte|varios)$/

function extraerDocumento(identifiers: unknown): DocumentoPaciente | null {
  if (!Array.isArray(identifiers)) return null
  for (const id of identifiers) {
    const obj = asObjeto(id)
    if (!obj || typeof obj.system !== 'string' || typeof obj.value !== 'string' || !obj.value) continue
    const m = RE_TIPO_DOC.exec(obj.system)
    if (m) return { tipoOsde: m[1] as TipoDocumentoOsde, valor: obj.value }
  }
  return null
}

function extraerContactNumeroSocio(contact: unknown): string | null {
  if (!Array.isArray(contact)) return null
  for (const c of contact) {
    const relationship = asObjeto(c)?.relationship
    if (!Array.isArray(relationship)) continue
    for (const r of relationship) {
      const coding = asObjeto(r)?.coding
      if (!Array.isArray(coding)) continue
      for (const cod of coding) {
        const codObj = asObjeto(cod)
        if (codObj?.system === 'http://osde.com.ar/numerosocio' && typeof codObj.code === 'string' && codObj.code) {
          return codObj.code
        }
      }
    }
  }
  return null
}

function esGenderValido(v: unknown): v is GenderOsde {
  return v === 'male' || v === 'female' || v === 'other' || v === 'unknown'
}

function esBirthDateValido(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = parseISO(v)
  return isValid(d) && format(d, 'yyyy-MM-dd') === v
}

// -----------------------------------------------------------------------
// Mapeos de catálogo OSDE → columnas de Klia (decisiones del usuario)
// -----------------------------------------------------------------------

const MAPA_TIPO_DOCUMENTO: Record<TipoDocumentoOsde, string | null> = {
  dni: 'DNI',
  'lc-le': 'LE',
  ci: 'CI',
  pasaporte: 'Pasaporte',
  // 'varios' no tiene equivalente en pacientes.tipo_documento (que acepta
  // NULL) — se guarda NULL, el valor del documento igual va en `dni`.
  varios: null,
}

export function mapTipoDocumento(tipoOsde: TipoDocumentoOsde): string | null {
  return MAPA_TIPO_DOCUMENTO[tipoOsde]
}

const MAPA_SEXO: Record<GenderOsde, string> = { male: 'M', female: 'F', other: 'O', unknown: 'X' }

export function mapSexo(gender: GenderOsde): string {
  return MAPA_SEXO[gender]
}

// Inversas de los mapeos de arriba — para reconstruir el Patient contained
// de la respuesta de cancelarturno a partir de la fila ya guardada en
// `pacientes` (esa request no vuelve a traer los datos del paciente).
const MAPA_TIPO_DOCUMENTO_INVERSO: Record<string, TipoDocumentoOsde> = {
  DNI: 'dni',
  LE: 'lc-le',
  CI: 'ci',
  Pasaporte: 'pasaporte',
}

export function tipoDocumentoDesdeKlia(tipoDocumento: string | null): TipoDocumentoOsde {
  if (!tipoDocumento) return 'varios'
  return MAPA_TIPO_DOCUMENTO_INVERSO[tipoDocumento] ?? 'varios'
}

const MAPA_SEXO_INVERSO: Record<string, GenderOsde> = { M: 'male', F: 'female', O: 'other', X: 'unknown' }

export function generoDesdeSexo(sexo: string | null): GenderOsde {
  return (sexo && MAPA_SEXO_INVERSO[sexo]) || 'unknown'
}

// -----------------------------------------------------------------------
// _id (query param) → bigint de osde_slots
// -----------------------------------------------------------------------

export function parseSlotId(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : null
}

// -----------------------------------------------------------------------
// Patient contained
// -----------------------------------------------------------------------

function parsePatient(patientResource: unknown): { ok: true; datos: PatientParseado } | { ok: false; mensaje: string } {
  const p = asObjeto(patientResource)
  if (!p) return { ok: false, mensaje: 'Falta el contained Patient "paciente"' }

  const ic = textoIdentifier(p.identifier, 'http://osde.com.ar/ic')
  const numeroSocioIdentifier = textoIdentifier(p.identifier, 'http://osde.com.ar/numerosocio')
  const contactNumeroSocio = extraerContactNumeroSocio(p.contact)
  const numeroSocio = numeroSocioIdentifier ?? contactNumeroSocio
  if (!numeroSocio) return { ok: false, mensaje: 'Debe ingresar el número de socio (identifier numerosocio o contact.relationship)' }

  const documento = extraerDocumento(p.identifier)
  if (!documento) return { ok: false, mensaje: 'El Patient debe incluir al menos un documento (identifier de tipodocumento)' }

  const nameEntry = Array.isArray(p.name) ? asObjeto(p.name[0]) : null
  const family = typeof nameEntry?.family === 'string' ? nameEntry.family.trim() : ''
  const givenRaw = Array.isArray(nameEntry?.given) ? (nameEntry!.given as unknown[]) : []
  const given = givenRaw.filter((g): g is string => typeof g === 'string' && g.trim().length > 0).map((g) => g.trim())
  if (!family || given.length === 0) {
    return { ok: false, mensaje: 'El Patient debe incluir name[0].family y al menos un given' }
  }

  if (!esGenderValido(p.gender)) {
    return { ok: false, mensaje: 'El Patient.gender debe ser male, female, other o unknown' }
  }

  if (!esBirthDateValido(p.birthDate)) {
    return { ok: false, mensaje: 'El Patient.birthDate debe ser una fecha válida en formato YYYY-MM-DD' }
  }

  let email: string | null = null
  let phone: string | null = null
  let sms: string | null = null
  if (Array.isArray(p.telecom)) {
    for (const t of p.telecom) {
      const tel = asObjeto(t)
      if (!tel || typeof tel.value !== 'string' || !tel.value) continue
      if (tel.system === 'email' && !email) email = tel.value
      if (tel.system === 'phone' && !phone) phone = tel.value
      if (tel.system === 'sms' && !sms) sms = tel.value
    }
  }

  return {
    ok: true,
    datos: {
      ic,
      numeroSocio,
      documento,
      planPrefijo: extensionValueCode(p.extension, 'http://osde.com.ar/planprefijo'),
      planNombre: extensionValueCode(p.extension, 'http://osde.com.ar/plannombre'),
      plan: extensionValueCode(p.extension, 'http://osde.com.ar/plan'),
      family,
      given,
      telecomEmail: email,
      telecomTelefono: phone ?? sms,
      gender: p.gender,
      birthDate: p.birthDate,
      contactNumeroSocio,
    },
  }
}

// -----------------------------------------------------------------------
// Appointment (body completo del PUT)
// -----------------------------------------------------------------------

export function parseAppointmentBody(body: unknown): ResultadoParseoAppointment {
  const b = asObjeto(body)
  if (!b) return { ok: false, mensaje: 'El body no es un JSON de Appointment válido' }

  if (b.resourceType !== 'Appointment') return { ok: false, mensaje: 'El body debe ser un Appointment' }
  if (b.status !== 'booked') return { ok: false, mensaje: 'El Appointment.status debe ser "booked"' }

  const identifierList = b.identifier
  const identifierOsdeUuid = Array.isArray(identifierList) ? asObjeto(identifierList[0])?.value : undefined
  if (typeof identifierOsdeUuid !== 'string' || !UUID_RE.test(identifierOsdeUuid)) {
    return { ok: false, mensaje: 'identifier[0].value debe ser un UUID válido' }
  }

  const contained = Array.isArray(b.contained) ? b.contained : []

  const practitioner = contained.map(asObjeto).find((c) => c?.resourceType === 'Practitioner' && c.id === 'prestador')
  if (!practitioner) return { ok: false, mensaje: 'Falta el contained Practitioner "prestador"' }
  const cuit = textoIdentifier(practitioner.identifier, 'http://www.afip.gob.ar/cuit')
  if (!cuit || !CUIT_RE.test(cuit)) return { ok: false, mensaje: 'El Practitioner "prestador" debe incluir un CUIT válido (identifier AFIP)' }

  const location = contained.map(asObjeto).find((c) => c?.resourceType === 'Location' && c.id === 'consultorio')
  if (!location) return { ok: false, mensaje: 'Falta el contained Location "consultorio"' }
  const sucursalId = textoIdentifier(location.identifier, 'http://osde.com.ar/consultorio')
  if (!sucursalId || !UUID_RE.test(sucursalId)) {
    return { ok: false, mensaje: 'El Location "consultorio" debe incluir un identificador de sede válido' }
  }

  const patientResource = contained.find((c) => asObjeto(c)?.resourceType === 'Patient' && asObjeto(c)?.id === 'paciente')
  const patientResultado = parsePatient(patientResource)
  if (!patientResultado.ok) return patientResultado

  const start = b.start
  const end = b.end
  if (
    typeof start !== 'string' || typeof end !== 'string' ||
    Number.isNaN(new Date(start).getTime()) || Number.isNaN(new Date(end).getTime())
  ) {
    return { ok: false, mensaje: 'El Appointment debe incluir start y end con fechas válidas' }
  }

  const minutesDurationRaw = b.minutesDuration
  const minutesDuration = typeof minutesDurationRaw === 'number' && Number.isFinite(minutesDurationRaw) ? minutesDurationRaw : null

  const specialtyEntry = Array.isArray(b.specialty) ? asObjeto(b.specialty[0]) : null
  const specialtyCoding = Array.isArray(specialtyEntry?.coding) ? asObjeto(specialtyEntry!.coding[0]) : null
  const specialtyCode = typeof specialtyCoding?.code === 'string' ? specialtyCoding.code : null

  const appointmentTypeObj = asObjeto(b.appointmentType)
  const appointmentTypeCoding = Array.isArray(appointmentTypeObj?.coding) ? asObjeto(appointmentTypeObj!.coding[0]) : null
  const appointmentTypeCode = typeof appointmentTypeCoding?.code === 'string' ? appointmentTypeCoding.code : null

  const planPrefijoBody = extensionValueCode(b.extension, 'http://osde.com.ar/planprefijo')
  const planNombreBody = extensionValueCode(b.extension, 'http://osde.com.ar/plannombre')
  const planBody = extensionValueCode(b.extension, 'http://osde.com.ar/plan')

  return {
    ok: true,
    datos: {
      identifierOsdeUuid,
      cuit,
      sucursalId,
      patient: patientResultado.datos,
      specialtyCode,
      appointmentTypeCode,
      start,
      end,
      minutesDuration,
      // El plan puede venir en el Appointment raíz o solo en el Patient —
      // el raíz tiene prioridad, el del Patient es el fallback.
      planPrefijo: planPrefijoBody ?? patientResultado.datos.planPrefijo,
      planNombre: planNombreBody ?? patientResultado.datos.planNombre,
      plan: planBody ?? patientResultado.datos.plan,
    },
  }
}

// -----------------------------------------------------------------------
// Body de cancelarturno — mucho más chico que el de insertarturno: solo
// status + cancelationReason.
// -----------------------------------------------------------------------

export const CODIGOS_CANCELACION_VALIDOS = ['pat-cpp', 'prov', 'oth-oerr'] as const
export type CodigoCancelacion = (typeof CODIGOS_CANCELACION_VALIDOS)[number]
export const SYSTEM_CANCELACION = 'http://terminology.hl7.org/CodeSystem/appointment-cancellation-reason'

export type CancelarTurnoParseado = { motivoCancelacion: CodigoCancelacion }
export type ResultadoParseoCancelarTurno = { ok: true; datos: CancelarTurnoParseado } | { ok: false; mensaje: string }

function esCodigoCancelacionValido(v: unknown): v is CodigoCancelacion {
  return typeof v === 'string' && (CODIGOS_CANCELACION_VALIDOS as readonly string[]).includes(v)
}

export function parseCancelarTurnoBody(body: unknown): ResultadoParseoCancelarTurno {
  const b = asObjeto(body)
  if (!b) return { ok: false, mensaje: 'El body no es un JSON de Appointment válido' }

  if (b.resourceType !== 'Appointment') return { ok: false, mensaje: 'El body debe ser un Appointment' }
  if (b.status !== 'cancelled') return { ok: false, mensaje: 'El Appointment.status debe ser "cancelled"' }

  const cancelationReason = asObjeto(b.cancelationReason)
  const coding = Array.isArray(cancelationReason?.coding) ? asObjeto(cancelationReason!.coding[0]) : null
  if (!coding || coding.system !== SYSTEM_CANCELACION) {
    return { ok: false, mensaje: `cancelationReason.coding[0].system debe ser "${SYSTEM_CANCELACION}"` }
  }
  if (!esCodigoCancelacionValido(coding.code)) {
    return { ok: false, mensaje: `cancelationReason.coding[0].code debe ser uno de: ${CODIGOS_CANCELACION_VALIDOS.join(', ')}` }
  }

  return { ok: true, datos: { motivoCancelacion: coding.code } }
}

// -----------------------------------------------------------------------
// Reconstrucción del Patient a partir de lo guardado en `pacientes` — usada
// por cancelarturno, que no vuelve a recibir los datos del paciente en el
// body. `ic` y el `plan` crudo nunca se persistieron en ningún lado (OSDE no
// los necesita de vuelta para cancelar) — quedan null, por lo que
// buildPatientContained ya los omite solo. `given` se reconstruye partiendo
// `nombre` por espacios — es el mismo criterio con el que se armó al
// guardarlo (join(' ')), así que es la vuelta fiel, no una invención.
// -----------------------------------------------------------------------

export function reconstruirPatientParseado(paciente: {
  nombre: string
  apellido: string
  dni: string | null
  tipo_documento: string | null
  sexo: string | null
  fecha_nacimiento: string | null
  email: string | null
  telefono: string | null
}, numeroSocio: string, planPrefijo: string | null, planNombre: string | null): PatientParseado {
  return {
    ic: null,
    numeroSocio,
    documento: { tipoOsde: tipoDocumentoDesdeKlia(paciente.tipo_documento), valor: paciente.dni ?? '' },
    planPrefijo,
    planNombre,
    plan: null,
    family: paciente.apellido,
    given: paciente.nombre.split(' ').filter(Boolean),
    telecomEmail: paciente.email,
    telecomTelefono: paciente.telefono,
    gender: generoDesdeSexo(paciente.sexo),
    birthDate: paciente.fecha_nacimiento ?? '',
    contactNumeroSocio: null,
  }
}

// -----------------------------------------------------------------------
// Patient contained de la RESPUESTA — "tal como se recibió, normalizado"
// -----------------------------------------------------------------------

export function buildPatientContained(p: PatientParseado): Record<string, unknown> {
  const identifier: Record<string, unknown>[] = []
  if (p.ic) identifier.push({ system: 'http://osde.com.ar/ic', value: p.ic })
  identifier.push({ system: 'http://osde.com.ar/numerosocio', value: p.numeroSocio })
  identifier.push({ system: `http://www.osde.com.ar/tipodocumento/${p.documento.tipoOsde}`, value: p.documento.valor })

  const extension: Record<string, unknown>[] = []
  if (p.plan) extension.push({ url: 'http://osde.com.ar/plan', valueCode: p.plan })
  if (p.planPrefijo) extension.push({ url: 'http://osde.com.ar/planprefijo', valueCode: p.planPrefijo })
  if (p.planNombre) extension.push({ url: 'http://osde.com.ar/plannombre', valueCode: p.planNombre })

  const telecom: Record<string, unknown>[] = []
  if (p.telecomTelefono) telecom.push({ system: 'phone', value: p.telecomTelefono })
  if (p.telecomEmail) telecom.push({ system: 'email', value: p.telecomEmail })

  return {
    resourceType: 'Patient',
    id: 'paciente',
    identifier,
    ...(extension.length ? { extension } : {}),
    name: [{ family: p.family, given: p.given }],
    ...(telecom.length ? { telecom } : {}),
    gender: p.gender,
    birthDate: p.birthDate,
    ...(p.contactNumeroSocio
      ? { contact: [{ relationship: [{ coding: [{ system: 'http://osde.com.ar/numerosocio', code: p.contactNumeroSocio }] }] }] }
      : {}),
  }
}
