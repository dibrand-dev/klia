import { NextResponse, type NextRequest } from 'next/server'
import { requireOsdeAuth } from '@/lib/osde/guard'
import { osdeError, operationOutcome } from '@/lib/osde/errors'
import { getOsdeConfig } from '@/lib/osde/config'
import { serviceClient } from '@/lib/supabase/service'
import { apellidoNombre, buildAppointmentResource, type DatosAppointmentResource } from '@/lib/osde/fhir-helpers'
import { UUID_RE, parseCancelarTurnoBody, reconstruirPatientParseado, SYSTEM_CANCELACION } from '@/lib/osde/insertarturno-parse'
import { sincronizarTurnoCancelado } from '@/lib/sync-google-calendar'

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

type BaseRespuesta = Omit<DatosAppointmentResource, 'status' | 'versionId' | 'cancelationReason'>

export async function PUT(req: NextRequest) {
  try {
    const auth = requireOsdeAuth(req)
    if (!auth.ok) return conNoStore(auth.response)

    const identifier = req.nextUrl.searchParams.get('identifier')
    if (!identifier || !UUID_RE.test(identifier)) {
      return badRequest400('El parámetro identifier debe ser un UUID válido')
    }

    const body = await req.json().catch(() => null)
    const parseo = parseCancelarTurnoBody(body)
    if (!parseo.ok) return badRequest400(parseo.mensaje)

    const db = serviceClient()
    const { providerCodigo } = await getOsdeConfig()

    // Buscar el turno OSDE por osde_uuid — único punto de entrada, osde_uuid
    // tiene índice único.
    const { data: osdeTurno, error: errOsdeTurno } = await db
      .from('osde_turnos')
      .select('id, profesional_id, turno_id, slot_id, numero_socio, plan_prefijo, plan_codigo, cancelado_at, motivo_cancelacion')
      .eq('osde_uuid', identifier)
      .maybeSingle()
    if (errOsdeTurno) throw new Error('No se pudo leer osde_turnos')
    // PENDIENTE DE CONFIRMAR CON OSDE: no tengo el código/formato exacto que
    // piden los documentos para "identifier inexistente" — reuso el shape
    // 422 ya establecido (mismo que insertarturno/disponibilidades) con un
    // código provisorio en vez de inventar uno que parezca "el de verdad".
    if (!osdeTurno) return businessError422('NO_ENCONTRADO', 'No existe un turno OSDE con ese identifier')

    // Todo lo que hace falta para reconstruir el Appointment, en cualquiera
    // de los dos caminos (idempotente o cancelación real) — se resuelve una
    // sola vez acá. Sin filtros de "activo/habilitado": esto es solo lectura
    // para mostrar un turno que ya existía, no una revalidación de negocio.
    const { data: slot, error: errSlot } = await db
      .from('osde_slots')
      .select('id, sucursal_id, inicio, fin, modalidad, estado, created_at')
      .eq('id', osdeTurno.slot_id)
      .maybeSingle()
    if (errSlot) throw new Error('No se pudo leer osde_slots')
    if (!slot) return businessError422('ERROR_SOCALO', 'El slot del turno ya no existe')

    const { data: turno, error: errTurno } = await db
      .from('turnos')
      .select('id, paciente_id, estado')
      .eq('id', osdeTurno.turno_id)
      .maybeSingle()
    if (errTurno) throw new Error('No se pudo leer turnos')
    if (!turno) return businessError422('ERROR_SOCALO', 'El turno ya no existe')

    const { data: osdeProfesional, error: errProf } = await db
      .from('osde_profesionales')
      .select('cuit, prefijo')
      .eq('profesional_id', osdeTurno.profesional_id)
      .maybeSingle()
    if (errProf) throw new Error('No se pudo leer osde_profesionales')
    if (!osdeProfesional) return businessError422('ERROR_SOCALO', 'El profesional del turno ya no existe')

    const { data: profile, error: errProfile } = await db
      .from('profiles')
      .select('nombre, apellido, email')
      .eq('id', osdeTurno.profesional_id)
      .single()
    if (errProfile || !profile) throw new Error('No se pudo leer profiles')

    const { data: sucursalReal, error: errSucReal } = await db
      .from('sucursales')
      .select('direccion')
      .eq('id', slot.sucursal_id)
      .maybeSingle()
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
    if (!paciente) return businessError422('ERROR_SOCALO', 'El paciente del turno ya no existe')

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

    const baseRespuesta: BaseRespuesta = {
      slotId: slot.id,
      inicio: slot.inicio,
      fin: slot.fin,
      createdAt: slot.created_at,
      identifierOsdeUuid: identifier,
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
      // osde_turnos no guarda qué specialty code usó la reserva original —
      // se omite en vez de adivinar cuál especialidad fue (ver comentario en
      // fhir-helpers.ts). Si OSDE necesita este campo de vuelta en la
      // cancelación, hace falta agregar una columna — no la agrego acá.
      especialidad: null,
      plan: null,
      planPrefijo: osdeTurno.plan_prefijo,
      planNombre,
    }

    // Idempotente: ya estaba cancelado — 200 con el motivo ya guardado, sin
    // tocar nada.
    if (osdeTurno.cancelado_at !== null) {
      return conNoStore(
        NextResponse.json(
          buildAppointmentResource({
            ...baseRespuesta,
            status: 'cancelled',
            versionId: '2',
            cancelationReason: { system: SYSTEM_CANCELACION, code: osdeTurno.motivo_cancelacion ?? parseo.datos.motivoCancelacion },
          }),
        ),
      )
    }

    const ahora = new Date().toISOString()

    // Reclamo atómico — mismo patrón que la rotación de refresh token: un
    // único UPDATE ... WHERE cancelado_at IS NULL. Si pierde la carrera
    // contra otra cancelación concurrente (ej. un reintento de OSDE en
    // simultáneo), cae al mismo camino idempotente de abajo.
    const { data: claim, error: errClaim } = await db
      .from('osde_turnos')
      .update({ cancelado_at: ahora, motivo_cancelacion: parseo.datos.motivoCancelacion })
      .eq('osde_uuid', identifier)
      .is('cancelado_at', null)
      .select('id')
    if (errClaim) throw new Error('No se pudo actualizar osde_turnos')

    if (!claim || claim.length === 0) {
      const { data: osdeTurnoAhora, error: errReread } = await db
        .from('osde_turnos')
        .select('motivo_cancelacion')
        .eq('osde_uuid', identifier)
        .maybeSingle()
      if (errReread) throw new Error('No se pudo releer osde_turnos')
      return conNoStore(
        NextResponse.json(
          buildAppointmentResource({
            ...baseRespuesta,
            status: 'cancelled',
            versionId: '2',
            cancelationReason: { system: SYSTEM_CANCELACION, code: osdeTurnoAhora?.motivo_cancelacion ?? parseo.datos.motivoCancelacion },
          }),
        ),
      )
    }

    // Cancelar el turno real — "OSDE: <código>" en vez del código crudo acá
    // (a diferencia de osde_turnos.motivo_cancelacion), porque esta columna
    // la lee el profesional en la ficha del paciente (TurnoDetalleModal), no
    // OSDE. Si falla, compensar revirtiendo el reclamo de arriba.
    const estadoOriginalTurno = turno.estado
    const { error: errCancelarTurno } = await db
      .from('turnos')
      .update({ estado: 'cancelado', motivo_cancelacion: `OSDE: ${parseo.datos.motivoCancelacion}` })
      .eq('id', osdeTurno.turno_id)
    if (errCancelarTurno) {
      await db.from('osde_turnos').update({ cancelado_at: null, motivo_cancelacion: null }).eq('osde_uuid', identifier)
      console.error('[osde/cancelarturno] error cancelando el turno')
      return conNoStore(osdeError(req, 500, 'Error interno'))
    }

    // Liberar el slot solo si sigue siendo futuro y sigue 'ocupado' por este
    // turno — uno ya vencido no se libera (quedaría publicando un horario
    // que ya pasó). Nota: esto permite cancelar un turno aunque ya haya
    // pasado (solo cambia si el slot vuelve a 'libre' o no) — el texto no
    // pide bloquear la cancelación en sí para ese caso, así que no lo
    // bloqueo; "turno ya pasado" como motivo de RECHAZO queda pendiente de
    // confirmar si la spec real lo exige.
    const slotEsFuturo = new Date(slot.inicio).getTime() > Date.now()
    if (slotEsFuturo && slot.estado === 'ocupado') {
      const { error: errLiberarSlot } = await db
        .from('osde_slots')
        .update({ estado: 'libre', updated_at: ahora })
        .eq('id', osdeTurno.slot_id)
        .eq('estado', 'ocupado')
      if (errLiberarSlot) {
        await db.from('turnos').update({ estado: estadoOriginalTurno, motivo_cancelacion: null }).eq('id', osdeTurno.turno_id)
        await db.from('osde_turnos').update({ cancelado_at: null, motivo_cancelacion: null }).eq('osde_uuid', identifier)
        console.error('[osde/cancelarturno] error liberando el slot')
        return conNoStore(osdeError(req, 500, 'Error interno'))
      }
    }

    // Google Calendar — solo en producción (nunca en staging), y solo si el
    // profesional tiene Google conectado (lo resuelve la función misma).
    // Nunca debe romper la cancelación ya confirmada en la base. Nunca manda
    // mail al paciente (sincronizarTurnoCancelado no lo hace).
    if (process.env.VERCEL_ENV === 'production') {
      try {
        await sincronizarTurnoCancelado(osdeTurno.turno_id, osdeTurno.profesional_id)
      } catch {
        console.error('[osde/cancelarturno] error sincronizando Google Calendar')
      }
    }

    return conNoStore(
      NextResponse.json(
        buildAppointmentResource({
          ...baseRespuesta,
          status: 'cancelled',
          versionId: '2',
          cancelationReason: { system: SYSTEM_CANCELACION, code: parseo.datos.motivoCancelacion },
        }),
      ),
    )
  } catch {
    console.error('[osde/cancelarturno] error inesperado')
    return conNoStore(osdeError(req, 500, 'Error interno'))
  }
}
