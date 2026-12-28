import { NextResponse, type NextRequest } from 'next/server'
import { requireOsdeAuth } from '@/lib/osde/guard'
import { osdeError, operationOutcome } from '@/lib/osde/errors'
import { serviceClient } from '@/lib/supabase/service'
import { buildAppointmentResource } from '@/lib/osde/fhir-helpers'
import { UUID_RE, parseCancelarTurnoBody, SYSTEM_CANCELACION } from '@/lib/osde/insertarturno-parse'
import { reconstruirDatosOsdeTurno } from '@/lib/osde/reconstruir-appointment'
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

const MENSAJE_POR_RAZON: Record<string, string> = {
  slot_faltante: 'El slot del turno ya no existe',
  turno_faltante: 'El turno ya no existe',
  profesional_faltante: 'El profesional del turno ya no existe',
  paciente_faltante: 'El paciente del turno ya no existe',
}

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

    const reconstruido = await reconstruirDatosOsdeTurno(db, { osdeUuid: identifier })
    if (!reconstruido.ok) {
      if (reconstruido.razon === 'no_encontrado') {
        // PENDIENTE DE CONFIRMAR CON OSDE: no tengo el código/formato exacto
        // que piden los documentos para "identifier inexistente" — reuso el
        // shape 422 ya establecido con un código provisorio en vez de
        // inventar uno que parezca "el de verdad".
        return businessError422('NO_ENCONTRADO', 'No existe un turno OSDE con ese identifier')
      }
      return businessError422('ERROR_SOCALO', MENSAJE_POR_RAZON[reconstruido.razon] ?? 'Inconsistencia de datos')
    }
    const { osdeTurno, turno, slot, baseRespuesta } = reconstruido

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
