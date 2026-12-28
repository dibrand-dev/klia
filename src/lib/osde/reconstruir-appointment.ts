// Reconstruye todo lo necesario para armar un Appointment (vía
// buildAppointmentResource) a partir de una fila de osde_turnos — sin el
// body original de la request, que es exactamente el caso de cancelarturno
// (inbound, re-responde el estado actual) y de la cola Klia→OSDE (outbound,
// manda el estado actual). Un solo lugar para esta reconstrucción, no
// duplicada entre los dos.

import type { serviceClient } from '@/lib/supabase/service'
import { getOsdeConfig } from '@/lib/osde/config'
import { apellidoNombre, type DatosAppointmentResource } from '@/lib/osde/fhir-helpers'
import { reconstruirPatientParseado } from '@/lib/osde/insertarturno-parse'

export type OsdeTurnoRow = {
  id: string
  osde_uuid: string
  profesional_id: string
  turno_id: string
  slot_id: number
  numero_socio: string | null
  plan_prefijo: string | null
  plan_codigo: string | null
  cancelado_at: string | null
  motivo_cancelacion: string | null
}

export type SlotRow = {
  id: number
  sucursal_id: string
  inicio: string
  fin: string
  modalidad: string
  estado: string
  created_at: string
}

export type TurnoRow = { id: string; estado: string }

export type BaseRespuesta = Omit<DatosAppointmentResource, 'status' | 'versionId' | 'cancelationReason'>

export type ResultadoReconstruccion =
  | { ok: true; osdeTurno: OsdeTurnoRow; turno: TurnoRow; slot: SlotRow; baseRespuesta: BaseRespuesta }
  | { ok: false; razon: 'no_encontrado' | 'slot_faltante' | 'turno_faltante' | 'profesional_faltante' | 'paciente_faltante' }

type Filtro = { osdeUuid: string } | { osdeTurnoId: string }

export async function reconstruirDatosOsdeTurno(db: ReturnType<typeof serviceClient>, filtro: Filtro): Promise<ResultadoReconstruccion> {
  let query = db
    .from('osde_turnos')
    .select('id, osde_uuid, profesional_id, turno_id, slot_id, numero_socio, plan_prefijo, plan_codigo, cancelado_at, motivo_cancelacion')
  query = 'osdeUuid' in filtro ? query.eq('osde_uuid', filtro.osdeUuid) : query.eq('id', filtro.osdeTurnoId)
  const { data: osdeTurno, error: errOsdeTurno } = await query.maybeSingle()
  if (errOsdeTurno) throw new Error('No se pudo leer osde_turnos')
  if (!osdeTurno) return { ok: false, razon: 'no_encontrado' }

  // Sin filtros de "activo/habilitado": esto es solo lectura para
  // reconstruir un turno que ya existía, no una revalidación de negocio.
  const { data: slot, error: errSlot } = await db
    .from('osde_slots')
    .select('id, sucursal_id, inicio, fin, modalidad, estado, created_at')
    .eq('id', osdeTurno.slot_id)
    .maybeSingle()
  if (errSlot) throw new Error('No se pudo leer osde_slots')
  if (!slot) return { ok: false, razon: 'slot_faltante' }

  const { data: turno, error: errTurno } = await db.from('turnos').select('id, paciente_id, estado').eq('id', osdeTurno.turno_id).maybeSingle()
  if (errTurno) throw new Error('No se pudo leer turnos')
  if (!turno) return { ok: false, razon: 'turno_faltante' }

  const { data: osdeProfesional, error: errProf } = await db
    .from('osde_profesionales')
    .select('cuit, prefijo')
    .eq('profesional_id', osdeTurno.profesional_id)
    .maybeSingle()
  if (errProf) throw new Error('No se pudo leer osde_profesionales')
  if (!osdeProfesional) return { ok: false, razon: 'profesional_faltante' }

  const { data: profile, error: errProfile } = await db
    .from('profiles')
    .select('nombre, apellido, email')
    .eq('id', osdeTurno.profesional_id)
    .single()
  if (errProfile || !profile) throw new Error('No se pudo leer profiles')

  const { data: sucursalReal, error: errSucReal } = await db.from('sucursales').select('direccion').eq('id', slot.sucursal_id).maybeSingle()
  if (errSucReal) throw new Error('No se pudo leer sucursales')

  const { data: osdeSucursal, error: errOsdeSuc } = await db
    .from('osde_sucursales')
    .select('telefono, email')
    .eq('profesional_id', osdeTurno.profesional_id)
    .eq('sucursal_id', slot.sucursal_id)
    .maybeSingle()
  if (errOsdeSuc) throw new Error('No se pudo leer osde_sucursales')

  const { data: paciente, error: errPaciente } = await db
    .from('pacientes')
    .select('nombre, apellido, dni, tipo_documento, sexo, fecha_nacimiento, email, telefono')
    .eq('id', turno.paciente_id)
    .maybeSingle()
  if (errPaciente) throw new Error('No se pudo leer pacientes')
  if (!paciente) return { ok: false, razon: 'paciente_faltante' }

  // plan_nombre no se guarda en osde_turnos (solo plan_prefijo y el
  // plan_codigo interno del profesional) — se recupera por la misma tabla
  // de matching que usó insertarturno, nunca inventado.
  let planNombre: string | null = null
  if (osdeTurno.plan_codigo) {
    const { data: planRow, error: errPlanRow } = await db
      .from('osde_profesional_planes')
      .select('plan_nombre')
      .eq('profesional_id', osdeTurno.profesional_id)
      .eq('plan_codigo', osdeTurno.plan_codigo)
      .maybeSingle()
    if (errPlanRow) throw new Error('No se pudo leer osde_profesional_planes')
    planNombre = planRow?.plan_nombre ?? null
  }

  const patient = reconstruirPatientParseado(paciente, osdeTurno.numero_socio ?? '', osdeTurno.plan_prefijo, planNombre)
  const nombreCompleto = apellidoNombre(profile.apellido, profile.nombre)
  const { providerCodigo } = await getOsdeConfig()

  const baseRespuesta: BaseRespuesta = {
    slotId: slot.id,
    inicio: slot.inicio,
    fin: slot.fin,
    createdAt: slot.created_at,
    identifierOsdeUuid: osdeTurno.osde_uuid,
    cuit: osdeProfesional.cuit,
    sucursalId: slot.sucursal_id,
    nombreCompleto,
    prefijo: osdeProfesional.prefijo,
    emailProfesional: profile.email,
    direccionCompleta: sucursalReal?.direccion ?? null,
    telefonoSede: osdeSucursal?.telefono ?? null,
    emailSede: osdeSucursal?.email ?? null,
    providerCodigo,
    patient,
    // osde_turnos no guarda qué specialty code usó la reserva original — se
    // omite en vez de adivinar cuál especialidad fue.
    especialidad: null,
    plan: null,
    planPrefijo: osdeTurno.plan_prefijo,
    planNombre,
  }

  return { ok: true, osdeTurno, turno, slot, baseRespuesta }
}
