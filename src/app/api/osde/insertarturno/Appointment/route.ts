import { NextResponse, type NextRequest } from 'next/server'
import { requireOsdeAuth } from '@/lib/osde/guard'
import { osdeError, operationOutcome } from '@/lib/osde/errors'
import { getOsdeConfig } from '@/lib/osde/config'
import { serviceClient } from '@/lib/supabase/service'
import { ESTADO_TURNO_CANCELADO } from '@/lib/booking/slots'
import { matchSpecialty, type EspecialidadDelProfesional } from '@/lib/osde/especialidades'
import { apellidoNombre, buildPractitionerContained, buildLocationContained, isoArtConMs, isoArtSinMs } from '@/lib/osde/fhir-helpers'
import {
  parseSlotId,
  parseAppointmentBody,
  mapTipoDocumento,
  mapSexo,
  buildPatientContained,
  type AppointmentParseado,
  type PatientParseado,
} from '@/lib/osde/insertarturno-parse'
import { normalizarDni, elegirPacienteExistente, type CandidatoDedupe, type DatosReservaDedupe } from '@/lib/pacientes/duplicados'
import { sincronizarTurnoCreado } from '@/lib/sync-google-calendar'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

function conNoStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function badRequest400(mensaje: string): NextResponse {
  return conNoStore(operationOutcome(400, 'structure', mensaje))
}

function businessError422(codigo: string, descripcion: string): NextResponse {
  return conNoStore(operationOutcome(422, 'invalid', `${codigo}: ${descripcion}`))
}

type SlotRow = {
  id: number
  profesional_id: string
  sucursal_id: string
  inicio: string
  fin: string
  modalidad: string
  estado: string
  created_at: string
}

// -----------------------------------------------------------------------
// Armado del Appointment "booked" de respuesta — reusa los mismos
// constructores de Practitioner/Location que disponibilidades y el propio
// de Patient (insertarturno-parse.ts), nunca duplicados acá.
// -----------------------------------------------------------------------

function buildAppointmentResponse(params: {
  slot: SlotRow
  datos: AppointmentParseado
  especialidadNombre: string
  nombreCompleto: string
  prefijo: string
  emailProfesional: string | null
  direccionCompleta: string | null
  telefonoSede: string | null
  emailSede: string | null
  providerCodigo: string
}): Record<string, unknown> {
  const { slot, datos } = params
  const inicio = new Date(slot.inicio)
  const fin = new Date(slot.fin)
  const minutesDuration = Math.round((fin.getTime() - inicio.getTime()) / 60000)

  const contained = [
    buildPractitionerContained({ cuit: datos.cuit, nombreCompleto: params.nombreCompleto, prefijo: params.prefijo, email: params.emailProfesional }),
    buildLocationContained({ sucursalId: datos.sucursalId, telefono: params.telefonoSede, email: params.emailSede, direccionCompleta: params.direccionCompleta }),
    buildPatientContained(datos.patient),
  ]

  const extension: Record<string, unknown>[] = [
    ...(datos.plan ? [{ url: 'http://osde.com.ar/plan', valueCode: datos.plan }] : []),
    ...(datos.planPrefijo ? [{ url: 'http://osde.com.ar/planprefijo', valueCode: datos.planPrefijo }] : []),
    ...(datos.planNombre ? [{ url: 'http://osde.com.ar/plannombre', valueCode: datos.planNombre }] : []),
    { url: 'http://osde.com.ar/network-reference', valueReference: { reference: `Organization/${params.providerCodigo}` } },
  ]

  const nombrePaciente = `${datos.patient.family}, ${datos.patient.given.join(' ')}`

  return {
    resourceType: 'Appointment',
    id: String(slot.id),
    meta: { versionId: '1', lastUpdated: isoArtConMs(new Date()) },
    identifier: [{ value: datos.identifierOsdeUuid }],
    contained,
    status: 'booked',
    specialty: [{ coding: [{ code: datos.specialtyCode ?? '', display: params.especialidadNombre }] }],
    appointmentType: {
      coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' }],
      text: 'Turno Presencial',
    },
    start: isoArtSinMs(inicio),
    end: isoArtSinMs(fin),
    minutesDuration,
    created: isoArtSinMs(new Date(slot.created_at)),
    participant: [
      { actor: { reference: '#prestador', display: params.nombreCompleto }, status: 'needs-action' },
      { actor: { reference: '#consultorio', display: params.direccionCompleta ?? '' }, status: 'needs-action' },
      { actor: { reference: '#paciente', display: nombrePaciente }, status: 'needs-action' },
    ],
    extension,
  }
}

// -----------------------------------------------------------------------
// Matching/alta de paciente — NO usa buscarCandidatosDedupe (trae toda la
// cartera, no escala). Orden: dni normalizado → numero_afiliado → crear.
// Con 2+ candidatos en cualquiera de los dos pasos, se desempata con
// elegirPacienteExistente sobre esos pocos. Solo completa campos vacíos,
// nunca pisa un dato ya cargado por el profesional.
// -----------------------------------------------------------------------

type CandidatoPaciente = CandidatoDedupe & {
  tipo_documento: string | null
  sexo: string | null
  fecha_nacimiento: string | null
  obra_social: string | null
  obra_social_plan: string | null
  numero_afiliado: string | null
}

const SELECT_CANDIDATO_PACIENTE =
  'id, nombre, apellido, dni, email, telefono, activo, created_at, tipo_documento, sexo, fecha_nacimiento, obra_social, obra_social_plan, numero_afiliado'

async function resolverPaciente(
  db: ReturnType<typeof serviceClient>,
  profesionalId: string,
  patient: PatientParseado,
  planPrefijo: string | null,
  planNombre: string | null,
): Promise<string> {
  const dniNormalizado = normalizarDni(patient.documento.valor)

  let candidatos: CandidatoPaciente[] = []

  if (dniNormalizado) {
    const { data, error } = await db
      .from('pacientes')
      .select(SELECT_CANDIDATO_PACIENTE)
      .eq('terapeuta_id', profesionalId)
      .eq('dni', dniNormalizado)
    if (error) throw new Error('No se pudo leer pacientes (por dni)')
    candidatos = (data ?? []) as CandidatoPaciente[]
  }

  if (candidatos.length === 0) {
    const { data, error } = await db
      .from('pacientes')
      .select(SELECT_CANDIDATO_PACIENTE)
      .eq('terapeuta_id', profesionalId)
      .eq('numero_afiliado', patient.numeroSocio)
    if (error) throw new Error('No se pudo leer pacientes (por numero_afiliado)')
    candidatos = (data ?? []) as CandidatoPaciente[]
  }

  let elegido: CandidatoPaciente | null = null
  if (candidatos.length === 1) {
    elegido = candidatos[0]
  } else if (candidatos.length > 1) {
    const datosReserva: DatosReservaDedupe = {
      nombre: patient.given.join(' '),
      apellido: patient.family,
      dni: patient.documento.valor,
      email: patient.telecomEmail,
      telefono: patient.telecomTelefono,
    }
    elegido = elegirPacienteExistente(candidatos, datosReserva)
  }

  if (elegido) {
    const patch: Record<string, unknown> = {}
    if (!elegido.activo) patch.activo = true
    if (!elegido.dni) patch.dni = patient.documento.valor
    if (!elegido.tipo_documento) {
      const tipoMapeado = mapTipoDocumento(patient.documento.tipoOsde)
      if (tipoMapeado !== null) patch.tipo_documento = tipoMapeado
    }
    if (!elegido.sexo) patch.sexo = mapSexo(patient.gender)
    if (!elegido.fecha_nacimiento) patch.fecha_nacimiento = patient.birthDate
    if (patient.telecomEmail && !elegido.email) patch.email = patient.telecomEmail
    if (patient.telecomTelefono && !elegido.telefono) patch.telefono = patient.telecomTelefono
    if (!elegido.numero_afiliado) patch.numero_afiliado = patient.numeroSocio
    if (!elegido.obra_social) patch.obra_social = 'OSDE'
    if (!elegido.obra_social_plan && planPrefijo && planNombre) patch.obra_social_plan = `${planPrefijo} ${planNombre}`

    if (Object.keys(patch).length > 0) {
      const { error } = await db.from('pacientes').update(patch).eq('id', elegido.id)
      if (error) throw new Error('No se pudo actualizar el paciente existente')
    }
    return elegido.id
  }

  const { data: nuevo, error: errNuevo } = await db
    .from('pacientes')
    .insert({
      terapeuta_id: profesionalId,
      nombre: patient.given.join(' '),
      apellido: patient.family,
      dni: patient.documento.valor,
      tipo_documento: mapTipoDocumento(patient.documento.tipoOsde),
      sexo: mapSexo(patient.gender),
      fecha_nacimiento: patient.birthDate,
      email: patient.telecomEmail,
      telefono: patient.telecomTelefono,
      activo: true,
      numero_afiliado: patient.numeroSocio,
      obra_social: 'OSDE',
      obra_social_plan: planPrefijo && planNombre ? `${planPrefijo} ${planNombre}` : null,
    })
    .select('id')
    .single()
  if (errNuevo || !nuevo) throw new Error('No se pudo crear el paciente')
  return nuevo.id
}

// -----------------------------------------------------------------------
// Handler
// -----------------------------------------------------------------------

export async function PUT(req: NextRequest) {
  try {
    const auth = requireOsdeAuth(req)
    if (!auth.ok) return conNoStore(auth.response)

    const slotId = parseSlotId(req.nextUrl.searchParams.get('_id'))
    if (slotId === null) return badRequest400('El parámetro _id debe ser un número entero no negativo (id del slot)')

    const body = await req.json().catch(() => null)
    const parseo = parseAppointmentBody(body)
    if (!parseo.ok) return badRequest400(parseo.mensaje)
    const datos = parseo.datos

    const db = serviceClient()
    const { vrHabilitado, providerCodigo } = await getOsdeConfig()
    const ahora = new Date()

    // 1. Cargar el slot y validar profesional/sucursal/especialidad/
    //    duración/plan contra él.
    const { data: slot, error: errSlot } = await db
      .from('osde_slots')
      .select('id, profesional_id, sucursal_id, inicio, fin, modalidad, estado, created_at')
      .eq('id', slotId)
      .maybeSingle()
    if (errSlot) throw new Error('No se pudo leer osde_slots')
    if (!slot) return businessError422('NO_DISPONIBLE', 'El slot solicitado no existe')

    const { data: osdeProfesional, error: errProf } = await db
      .from('osde_profesionales')
      .select('profesional_id, prefijo')
      .eq('cuit', datos.cuit)
      .eq('habilitado', true)
      .maybeSingle()
    if (errProf) throw new Error('No se pudo leer osde_profesionales')
    if (!osdeProfesional || osdeProfesional.profesional_id !== slot.profesional_id) {
      return businessError422('NO_VALIDACION', 'El CUIT del prestador no coincide con el profesional del slot, o no está habilitado')
    }
    const profesionalId = osdeProfesional.profesional_id
    if (!osdeProfesional.prefijo?.trim()) {
      return businessError422('ERROR_SOCALO', 'Falta configurar el prefijo del profesional')
    }

    if (datos.sucursalId !== slot.sucursal_id) {
      return businessError422('NO_VALIDACION', 'El consultorio no coincide con la sede del slot')
    }
    const { data: osdeSucursal, error: errSuc } = await db
      .from('osde_sucursales')
      .select('telefono, email')
      .eq('profesional_id', profesionalId)
      .eq('sucursal_id', datos.sucursalId)
      .eq('habilitado', true)
      .maybeSingle()
    if (errSuc) throw new Error('No se pudo leer osde_sucursales')
    if (!osdeSucursal) return businessError422('NO_VALIDACION', 'El consultorio no está habilitado para OSDE')

    const { data: sucursalReal, error: errSucReal } = await db
      .from('sucursales')
      .select('direccion')
      .eq('id', datos.sucursalId)
      .eq('activo', true)
      .maybeSingle()
    if (errSucReal) throw new Error('No se pudo leer sucursales')
    if (!sucursalReal) return businessError422('ERROR_SOCALO', 'La sede del slot ya no existe o está inactiva')

    const { data: profEspecialidades, error: errProfEsp } = await db
      .from('osde_profesional_especialidades')
      .select('codigo_osde')
      .eq('profesional_id', profesionalId)
    if (errProfEsp) throw new Error('No se pudo leer osde_profesional_especialidades')
    const codigosOsde = (profEspecialidades ?? []).map((p) => p.codigo_osde)
    const { data: especialidadesRows, error: errEsp } = codigosOsde.length
      ? await db.from('osde_especialidades').select('codigo_osde, nombre, snomed_code').in('codigo_osde', codigosOsde).eq('activo', true).order('codigo_osde', { ascending: true })
      : { data: [], error: null }
    if (errEsp) throw new Error('No se pudo leer osde_especialidades')
    const especialidadesDelProfesional: EspecialidadDelProfesional[] = (especialidadesRows ?? []).map((e) => ({
      codigoOsde: e.codigo_osde,
      nombre: e.nombre,
      snomedCode: e.snomed_code,
    }))
    const especialidadMatch = datos.specialtyCode ? matchSpecialty(datos.specialtyCode, especialidadesDelProfesional) : null
    if (!especialidadMatch) {
      return businessError422('NO_VALIDACION', 'La especialidad no coincide con las del profesional, o no está habilitada')
    }

    // Comparar INSTANTES, nunca strings.
    const slotInicioMs = new Date(slot.inicio).getTime()
    const slotFinMs = new Date(slot.fin).getTime()
    const slotDuracionMin = Math.round((slotFinMs - slotInicioMs) / 60000)
    if (new Date(datos.start).getTime() !== slotInicioMs || new Date(datos.end).getTime() !== slotFinMs) {
      return businessError422('NO_DURACION', 'start/end no coinciden con el horario del slot')
    }
    if (datos.minutesDuration !== null && datos.minutesDuration !== slotDuracionMin) {
      return businessError422('NO_DURACION', 'minutesDuration no coincide con la duración del slot')
    }

    if (datos.appointmentTypeCode === 'VR') {
      if (!vrHabilitado) return businessError422('ERROR_MODALIDAD', 'VR no está habilitado')
      if (slot.modalidad !== 'VR') return businessError422('NO_MODALIDAD', 'El slot no es de modalidad VR')
    } else if (datos.appointmentTypeCode === 'AMB') {
      if (slot.modalidad !== 'AMB') return businessError422('NO_MODALIDAD', 'El slot no es de modalidad AMB')
    } else {
      return businessError422('NO_MODALIDAD', 'appointmentType no reconocido')
    }

    const { data: planesProf, error: errPlanes } = await db
      .from('osde_profesional_planes')
      .select('plan_prefijo, plan_nombre, plan_codigo')
      .eq('profesional_id', profesionalId)
    if (errPlanes) throw new Error('No se pudo leer osde_profesional_planes')
    const planMatch = (planesProf ?? []).find((p) => p.plan_prefijo === datos.planPrefijo && p.plan_nombre === datos.planNombre)
    if (!planMatch) return businessError422('PLAN_NO_CORRESPONDE', 'El plan no corresponde a ningún plan habilitado del profesional')

    const { data: profile, error: errProfile } = await db
      .from('profiles')
      .select('nombre, apellido, email')
      .eq('id', profesionalId)
      .single()
    if (errProfile || !profile) throw new Error('No se pudo leer profiles')

    const nombreCompleto = apellidoNombre(profile.apellido, profile.nombre)
    const datosParaRespuesta = {
      slot: slot as SlotRow,
      datos,
      especialidadNombre: especialidadMatch.nombre,
      nombreCompleto,
      prefijo: osdeProfesional.prefijo,
      emailProfesional: profile.email,
      direccionCompleta: sucursalReal.direccion,
      telefonoSede: osdeSucursal.telefono,
      emailSede: osdeSucursal.email,
      providerCodigo,
    }

    // 2. Idempotencia — mismo osde_uuid, mismo slot, no cancelado: 200 sin
    //    crear nada de nuevo.
    const { data: osdeTurnoExistente, error: errOsdeTurnoExistente } = await db
      .from('osde_turnos')
      .select('slot_id, cancelado_at')
      .eq('osde_uuid', datos.identifierOsdeUuid)
      .maybeSingle()
    if (errOsdeTurnoExistente) throw new Error('No se pudo leer osde_turnos')

    if (osdeTurnoExistente) {
      if (osdeTurnoExistente.cancelado_at !== null || osdeTurnoExistente.slot_id !== slotId) {
        return businessError422('NO_VALIDACION', 'El identifier ya fue usado para otro turno, o ese turno está cancelado')
      }
      return conNoStore(NextResponse.json(buildAppointmentResponse(datosParaRespuesta)))
    }

    // 3. El slot tiene que seguir libre y en el futuro.
    if (slot.estado !== 'libre' || slotInicioMs <= ahora.getTime()) {
      return businessError422('NO_DISPONIBLE', 'El slot ya no está disponible')
    }

    // 4. Paciente: matching/alta.
    const pacienteId = await resolverPaciente(db, profesionalId, datos.patient, datos.planPrefijo, datos.planNombre)

    // 5. Solapamiento del PACIENTE (no del profesional — ese lo cubre el
    //    trigger prevent_turno_overlap al insertar el turno, paso 6).
    const { data: turnosDelPaciente, error: errTurnosPaciente } = await db
      .from('turnos')
      .select('fecha_hora, duracion_min')
      .eq('terapeuta_id', profesionalId)
      .eq('paciente_id', pacienteId)
      .not('estado', 'eq', ESTADO_TURNO_CANCELADO)
    if (errTurnosPaciente) throw new Error('No se pudo leer turnos (solapamiento)')
    const pisaOtroTurno = (turnosDelPaciente ?? []).some((t) => {
      const tStart = new Date(t.fecha_hora).getTime()
      const tEnd = tStart + t.duracion_min * 60000
      return slotInicioMs < tEnd && slotFinMs > tStart
    })
    if (pisaOtroTurno) return businessError422('SOLAPAMIENTO', 'El paciente ya tiene otro turno vigente en ese horario')

    // 6. Insertar el turno. Nunca cobrado: es un turno de obra social.
    //    monto:0, estado_pago:'bonificado' (no hay nada que cobrarle al
    //    paciente), tipo_turno:'sesion' sin tipo_turno_id propio de Klia
    //    (OSDE no referencia el catálogo de tipos de turno del profesional).
    let turnoId: string
    try {
      const { data: turnoNuevo, error: errTurno } = await db
        .from('turnos')
        .insert({
          terapeuta_id: profesionalId,
          paciente_id: pacienteId,
          fecha_hora: slot.inicio,
          duracion_min: slotDuracionMin,
          modalidad: 'presencial',
          estado: 'confirmado',
          sucursal_id: slot.sucursal_id,
          monto: 0,
          moneda: 'ARS',
          estado_pago: 'bonificado',
          tipo_turno: 'sesion',
          notas: 'Turno OSDE',
        })
        .select('id')
        .single()
      if (errTurno) throw errTurno
      if (!turnoNuevo) throw new Error('insert de turno sin resultado')
      turnoId = turnoNuevo.id
    } catch (e) {
      const mensaje = (e as { message?: string } | null)?.message ?? ''
      if (mensaje.includes('TURNO_OVERLAP')) {
        return businessError422('NO_DISPONIBLE', 'El profesional ya tiene otro turno en ese horario')
      }
      console.error('[osde/insertarturno] error creando el turno')
      return conNoStore(osdeError(req, 500, 'Error interno'))
    }

    // 7. Insertar osde_turnos — osde_turnos_slot_activo_uidx es la garantía
    //    atómica contra dobles reservas del mismo slot.
    const { error: errOsdeTurno } = await db
      .from('osde_turnos')
      .insert({
        osde_uuid: datos.identifierOsdeUuid,
        profesional_id: profesionalId,
        turno_id: turnoId,
        slot_id: slotId,
        numero_socio: datos.patient.numeroSocio,
        plan_prefijo: datos.planPrefijo,
        plan_codigo: planMatch.plan_codigo,
      })

    if (errOsdeTurno) {
      await db.from('turnos').delete().eq('id', turnoId)
      if (errOsdeTurno.code === '23505') {
        return businessError422('NO_DISPONIBLE', 'El slot ya fue reservado por otra solicitud')
      }
      console.error('[osde/insertarturno] error creando osde_turnos')
      return conNoStore(osdeError(req, 500, 'Error interno'))
    }

    // 8. Marcar el slot ocupado — atómico (WHERE estado='libre'); si no
    //    afecta filas, alguien más ganó la carrera entre el paso 3 y acá.
    const { data: slotActualizado, error: errUpdateSlot } = await db
      .from('osde_slots')
      .update({ estado: 'ocupado', updated_at: new Date().toISOString() })
      .eq('id', slotId)
      .eq('estado', 'libre')
      .select('id')

    if (errUpdateSlot) {
      await db.from('osde_turnos').delete().eq('turno_id', turnoId)
      await db.from('turnos').delete().eq('id', turnoId)
      console.error('[osde/insertarturno] error marcando el slot ocupado')
      return conNoStore(osdeError(req, 500, 'Error interno'))
    }
    if (!slotActualizado || slotActualizado.length === 0) {
      await db.from('osde_turnos').delete().eq('turno_id', turnoId)
      await db.from('turnos').delete().eq('id', turnoId)
      return businessError422('NO_DISPONIBLE', 'El slot ya no estaba disponible')
    }

    // 9. Google Calendar — solo en producción (nunca en staging) y solo si
    //    el profesional tiene Google conectado (lo resuelve la función
    //    misma, que no hace nada sin token). Nunca debe romper la reserva.
    if (process.env.VERCEL_ENV === 'production') {
      try {
        await sincronizarTurnoCreado(turnoId, profesionalId)
      } catch {
        console.error('[osde/insertarturno] error sincronizando Google Calendar')
      }
    }

    // 10. Respuesta.
    return conNoStore(NextResponse.json(buildAppointmentResponse(datosParaRespuesta)))
  } catch {
    console.error('[osde/insertarturno] error inesperado')
    return conNoStore(osdeError(req, 500, 'Error interno'))
  }
}
