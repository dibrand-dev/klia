// Corre con: npx tsx --test src/lib/osde/insertarturno-parse.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mapTipoDocumento,
  mapSexo,
  parseSlotId,
  parseAppointmentBody,
  tipoDocumentoDesdeKlia,
  generoDesdeSexo,
  parseCancelarTurnoBody,
  reconstruirPatientParseado,
  SYSTEM_CANCELACION,
} from './insertarturno-parse'

test('mapTipoDocumento mapea los 5 tipos OSDE', () => {
  assert.equal(mapTipoDocumento('dni'), 'DNI')
  assert.equal(mapTipoDocumento('lc-le'), 'LE')
  assert.equal(mapTipoDocumento('ci'), 'CI')
  assert.equal(mapTipoDocumento('pasaporte'), 'Pasaporte')
  assert.equal(mapTipoDocumento('varios'), null)
})

test('mapSexo mapea los 4 gender de FHIR', () => {
  assert.equal(mapSexo('male'), 'M')
  assert.equal(mapSexo('female'), 'F')
  assert.equal(mapSexo('other'), 'O')
  assert.equal(mapSexo('unknown'), 'X')
})

test('parseSlotId acepta enteros no negativos y rechaza el resto', () => {
  assert.equal(parseSlotId('17'), 17)
  assert.equal(parseSlotId('0'), 0)
  assert.equal(parseSlotId(null), null)
  assert.equal(parseSlotId(''), null)
  assert.equal(parseSlotId('-1'), null)
  assert.equal(parseSlotId('1.5'), null)
  assert.equal(parseSlotId('abc'), null)
  assert.equal(parseSlotId('17 '), null)
})

function appointmentValido(): Record<string, unknown> {
  return {
    resourceType: 'Appointment',
    status: 'booked',
    identifier: [{ value: '11111111-1111-1111-1111-111111111111' }],
    contained: [
      {
        resourceType: 'Practitioner',
        id: 'prestador',
        identifier: [{ system: 'http://www.afip.gob.ar/cuit', value: '20304050607' }],
      },
      {
        resourceType: 'Location',
        id: 'consultorio',
        identifier: [{ system: 'http://osde.com.ar/consultorio', value: '22222222-2222-2222-2222-222222222222' }],
      },
      {
        resourceType: 'Patient',
        id: 'paciente',
        identifier: [
          { system: 'http://osde.com.ar/ic', value: 'IC123' },
          { system: 'http://osde.com.ar/numerosocio', value: '555000111' },
          { system: 'http://www.osde.com.ar/tipodocumento/dni', value: '30111222' },
        ],
        extension: [
          { url: 'http://osde.com.ar/planprefijo', valueCode: '2' },
          { url: 'http://osde.com.ar/plannombre', valueCode: '410' },
          { url: 'http://osde.com.ar/plan', valueCode: '41' },
        ],
        name: [{ family: 'Pérez', given: ['Juana', 'Inés'] }],
        telecom: [
          { system: 'sms', value: '1150000000' },
          { system: 'phone', value: '1140000000' },
          { system: 'email', value: 'juana@example.com' },
        ],
        gender: 'female',
        birthDate: '1990-05-20',
        contact: [{ relationship: [{ coding: [{ system: 'http://osde.com.ar/numerosocio', code: '555000111' }] }] }],
      },
    ],
    specialty: [{ coding: [{ code: '126' }] }],
    appointmentType: { coding: [{ code: 'AMB' }] },
    start: '2026-12-20T10:30:00-03:00',
    end: '2026-12-20T11:00:00-03:00',
    minutesDuration: 30,
  }
}

test('parseAppointmentBody: body válido completo se parsea correctamente', () => {
  const r = parseAppointmentBody(appointmentValido())
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.datos.cuit, '20304050607')
  assert.equal(r.datos.sucursalId, '22222222-2222-2222-2222-222222222222')
  assert.equal(r.datos.identifierOsdeUuid, '11111111-1111-1111-1111-111111111111')
  assert.equal(r.datos.specialtyCode, '126')
  assert.equal(r.datos.appointmentTypeCode, 'AMB')
  assert.equal(r.datos.planPrefijo, '2')
  assert.equal(r.datos.planNombre, '410')
  assert.equal(r.datos.plan, '41')
  assert.equal(r.datos.minutesDuration, 30)
  assert.equal(r.datos.patient.numeroSocio, '555000111')
  assert.equal(r.datos.patient.documento.tipoOsde, 'dni')
  assert.equal(r.datos.patient.documento.valor, '30111222')
  assert.equal(r.datos.patient.family, 'Pérez')
  assert.deepEqual(r.datos.patient.given, ['Juana', 'Inés'])
  // 'phone' tiene prioridad sobre 'sms' cuando ambos están presentes.
  assert.equal(r.datos.patient.telecomTelefono, '1140000000')
  assert.equal(r.datos.patient.telecomEmail, 'juana@example.com')
  assert.equal(r.datos.patient.gender, 'female')
  assert.equal(r.datos.patient.birthDate, '1990-05-20')
})

test('parseAppointmentBody: toma el plan del Patient cuando falta en el Appointment raíz', () => {
  const body = appointmentValido()
  delete (body as Record<string, unknown>).extension // nunca estuvo en la raíz en este fixture, pero por las dudas
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.datos.planPrefijo, '2')
  assert.equal(r.datos.planNombre, '410')
})

test('parseAppointmentBody: status distinto de booked → error', () => {
  const body = appointmentValido()
  body.status = 'pending'
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: identifier[0].value no es UUID → error', () => {
  const body = appointmentValido()
  body.identifier = [{ value: 'no-es-un-uuid' }]
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: sin contained Practitioner "prestador" → error', () => {
  const body = appointmentValido()
  body.contained = (body.contained as unknown[]).filter((c) => (c as Record<string, unknown>).id !== 'prestador')
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: CUIT inválido (no 11 dígitos) → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const prestador = contained.find((c) => c.id === 'prestador')!
  prestador.identifier = [{ system: 'http://www.afip.gob.ar/cuit', value: '123' }]
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: sin contained Location "consultorio" → error', () => {
  const body = appointmentValido()
  body.contained = (body.contained as unknown[]).filter((c) => (c as Record<string, unknown>).id !== 'consultorio')
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: location.identifier no es UUID → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const consultorio = contained.find((c) => c.id === 'consultorio')!
  consultorio.identifier = [{ system: 'http://osde.com.ar/consultorio', value: 'no-uuid' }]
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: sin contained Patient "paciente" → error', () => {
  const body = appointmentValido()
  body.contained = (body.contained as unknown[]).filter((c) => (c as Record<string, unknown>).id !== 'paciente')
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: Patient sin ningún documento → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.identifier = [{ system: 'http://osde.com.ar/numerosocio', value: '555000111' }]
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: Patient sin número de socio (ni identifier ni contact) → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.identifier = [{ system: 'http://www.osde.com.ar/tipodocumento/dni', value: '30111222' }]
  paciente.contact = []
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: número de socio solo por contact.relationship también es válido', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.identifier = [{ system: 'http://www.osde.com.ar/tipodocumento/dni', value: '30111222' }]
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.datos.patient.numeroSocio, '555000111')
})

test('parseAppointmentBody: gender fuera de los 4 valores → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.gender = 'femenino'
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: birthDate con formato inválido → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.birthDate = '20-05-1990'
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: birthDate con fecha calendario inexistente → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.birthDate = '1990-02-30'
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: Patient sin name.family → error', () => {
  const body = appointmentValido()
  const contained = body.contained as Record<string, unknown>[]
  const paciente = contained.find((c) => c.id === 'paciente')!
  paciente.name = [{ given: ['Juana'] }]
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: falta start → error', () => {
  const body = appointmentValido()
  delete body.start
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: end con formato de fecha inválido → error', () => {
  const body = appointmentValido()
  body.end = 'no-es-una-fecha'
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: body que no es un objeto → error', () => {
  const r = parseAppointmentBody(null)
  assert.equal(r.ok, false)
})

test('parseAppointmentBody: resourceType distinto de Appointment → error', () => {
  const body = appointmentValido()
  body.resourceType = 'Patient'
  const r = parseAppointmentBody(body)
  assert.equal(r.ok, false)
})

test('tipoDocumentoDesdeKlia es la inversa de mapTipoDocumento para los 4 tipos con equivalente', () => {
  assert.equal(tipoDocumentoDesdeKlia('DNI'), 'dni')
  assert.equal(tipoDocumentoDesdeKlia('LE'), 'lc-le')
  assert.equal(tipoDocumentoDesdeKlia('CI'), 'ci')
  assert.equal(tipoDocumentoDesdeKlia('Pasaporte'), 'pasaporte')
  assert.equal(tipoDocumentoDesdeKlia(null), 'varios')
  assert.equal(tipoDocumentoDesdeKlia('LC'), 'varios') // valor desconocido, nunca explota
})

test('generoDesdeSexo es la inversa de mapSexo para los 4 valores', () => {
  assert.equal(generoDesdeSexo('M'), 'male')
  assert.equal(generoDesdeSexo('F'), 'female')
  assert.equal(generoDesdeSexo('O'), 'other')
  assert.equal(generoDesdeSexo('X'), 'unknown')
  assert.equal(generoDesdeSexo(null), 'unknown')
})

test('parseCancelarTurnoBody: body válido con cada código de cancelación', () => {
  for (const code of ['pat-cpp', 'prov', 'oth-oerr'] as const) {
    const r = parseCancelarTurnoBody({
      resourceType: 'Appointment',
      status: 'cancelled',
      cancelationReason: { coding: [{ system: SYSTEM_CANCELACION, code }] },
    })
    assert.equal(r.ok, true)
    if (r.ok) assert.equal(r.datos.motivoCancelacion, code)
  }
})

test('parseCancelarTurnoBody: status distinto de cancelled → error', () => {
  const r = parseCancelarTurnoBody({
    resourceType: 'Appointment',
    status: 'booked',
    cancelationReason: { coding: [{ system: SYSTEM_CANCELACION, code: 'prov' }] },
  })
  assert.equal(r.ok, false)
})

test('parseCancelarTurnoBody: system de cancelationReason incorrecto → error', () => {
  const r = parseCancelarTurnoBody({
    resourceType: 'Appointment',
    status: 'cancelled',
    cancelationReason: { coding: [{ system: 'http://otro-system', code: 'prov' }] },
  })
  assert.equal(r.ok, false)
})

test('parseCancelarTurnoBody: código de cancelación fuera de los 3 válidos → error', () => {
  const r = parseCancelarTurnoBody({
    resourceType: 'Appointment',
    status: 'cancelled',
    cancelationReason: { coding: [{ system: SYSTEM_CANCELACION, code: 'otro-codigo' }] },
  })
  assert.equal(r.ok, false)
})

test('parseCancelarTurnoBody: sin cancelationReason → error', () => {
  const r = parseCancelarTurnoBody({ resourceType: 'Appointment', status: 'cancelled' })
  assert.equal(r.ok, false)
})

test('reconstruirPatientParseado: parte el nombre guardado en given por espacios y mapea tipo/sexo', () => {
  const p = reconstruirPatientParseado(
    {
      nombre: 'Juana Inés',
      apellido: 'Pérez',
      dni: '30111222',
      tipo_documento: 'DNI',
      sexo: 'F',
      fecha_nacimiento: '1990-05-20',
      email: 'juana@example.com',
      telefono: '1140000000',
    },
    '555000111',
    '2',
    '410',
  )
  assert.deepEqual(p.given, ['Juana', 'Inés'])
  assert.equal(p.family, 'Pérez')
  assert.equal(p.documento.tipoOsde, 'dni')
  assert.equal(p.documento.valor, '30111222')
  assert.equal(p.gender, 'female')
  assert.equal(p.numeroSocio, '555000111')
  assert.equal(p.planPrefijo, '2')
  assert.equal(p.planNombre, '410')
  assert.equal(p.ic, null)
  assert.equal(p.plan, null)
})
