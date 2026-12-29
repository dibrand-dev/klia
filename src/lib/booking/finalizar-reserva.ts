import { enviarEmailPaciente } from '@/lib/brevo'
import { emailBookingConfirmacion } from '@/lib/email-templates'
import { sincronizarTurnoCreado } from '@/lib/sync-google-calendar'
import { formatFechaHoraArgentina } from '@/lib/timezone'
import { serviceClient as db } from '@/lib/supabase/service'
import { normalizarEmail } from '@/lib/pacientes/duplicados'
import { buildGCalUrl } from '@/lib/booking/google-calendar-link'

const MODALIDAD_LABEL: Record<string, string> = {
  presencial: 'Presencial',
  videollamada: 'Videollamada',
  telefonica: 'Telefónica',
}

export type MedioPago = 'mercadopago' | 'transferencia' | 'sin_pago'
export type DatosPago = { monto: number; moneda: string; referencia: string } | null

// Sibling de sincronizarTurnoCreado (mismo patrón: busca todo lo que necesita
// por turnoId/terapeutaId, no recibe el turno ya cargado — cada función queda
// autocontenida para que finalizarReservaConfirmada pueda aislar sus fallos).
// meetLink llega ya resuelto por finalizarReservaConfirmada (viene de la sync
// de Calendar que corrió justo antes, en el mismo request) — no se relee acá.
//
// emailReserva es el email tal como lo tipeó quien reservó (viene de
// reservas_pendientes_pago o del body del request, según el camino) — se usa
// como destinatario con prioridad sobre el de la ficha del paciente, porque
// la ficha reusada puede ser la de otra persona (ej. madre e hijo con el
// mismo email: el dedupe reusa la ficha de la madre, pero quien reservó y
// espera la confirmación es el hijo). Nunca se escribe en pacientes.email —
// solo cambia a quién se le manda ESTE mail puntual.
async function enviarEmailConfirmacionTurno(
  turnoId: string,
  terapeutaId: string,
  medioPago: MedioPago,
  pago: DatosPago,
  meetLink: string | null,
  emailReserva: string | null,
) {
  const supabase = db()

  const [{ data: turno }, { data: profile }] = await Promise.all([
    supabase.from('turnos').select('*, paciente:pacientes(*), tipo_turno_rel:tipos_turno(nombre), sucursal:sucursales(direccion)').eq('id', turnoId).single(),
    supabase.from('profiles').select('nombre, apellido, especialidad, email').eq('id', terapeutaId).single(),
  ])

  if (!turno || !profile) return
  const paciente = turno.paciente as Record<string, unknown> | null
  const destinatario = normalizarEmail(emailReserva) ?? normalizarEmail(paciente?.email as string | undefined)
  if (!paciente || !destinatario) return

  const fechaFmt = formatFechaHoraArgentina(turno.fecha_hora, 'fecha')
  const horaFmt = formatFechaHoraArgentina(turno.fecha_hora, 'hora')
  const tipoPropio = turno.tipo_turno_rel as { nombre: string } | { nombre: string }[] | null
  const nombreTipoPropio = Array.isArray(tipoPropio) ? tipoPropio[0]?.nombre : tipoPropio?.nombre
  const tipoLabel = nombreTipoPropio ?? (turno.notas?.includes('Entrevista') ? 'Entrevista inicial' : 'Sesión')
  const asunto = `Reserva confirmada con ${profile.nombre} ${profile.apellido} — Klia`

  // Botón "Agregar a Google Calendar" del mail — mismo generador que usa la
  // pantalla de confirmación (StepConfirmacion), pero con datos propios: sin
  // nada del paciente, y con la ubicación resuelta acá (sede si es presencial
  // y la tiene, el link de Meet si es videollamada, vacío en el resto).
  const sucursalRel = turno.sucursal as { direccion: string | null } | { direccion: string | null }[] | null
  const direccionSede = Array.isArray(sucursalRel) ? sucursalRel[0]?.direccion : sucursalRel?.direccion
  const modalidadLabelGCal = MODALIDAD_LABEL[turno.modalidad] ?? turno.modalidad
  const inicioGCal = new Date(turno.fecha_hora)
  const finGCal = new Date(inicioGCal.getTime() + turno.duracion_min * 60000)
  const gcalUrl = buildGCalUrl({
    title: `${tipoLabel} con ${profile.nombre} ${profile.apellido}${medioPago === 'transferencia' ? ' (pendiente de confirmación)' : ''}`,
    start: inicioGCal.toISOString(),
    end: finGCal.toISOString(),
    details: meetLink ? `${modalidadLabelGCal}. Unite acá: ${meetLink}` : modalidadLabelGCal,
    location: (turno.modalidad === 'presencial' && direccionSede) ? direccionSede : (turno.modalidad === 'videollamada' && meetLink ? meetLink : undefined),
  })

  const { messageId } = await enviarEmailPaciente({
    destinatario,
    nombreDestinatario: `${paciente.nombre as string} ${paciente.apellido as string}`,
    asunto,
    htmlContent: emailBookingConfirmacion({
      pacienteNombre: `${paciente.nombre as string} ${paciente.apellido as string}`,
      profesionalNombre: `${profile.nombre} ${profile.apellido}`,
      profesionalEmail: profile.email ?? null,
      especialidad: profile.especialidad ?? '',
      tipo: tipoLabel,
      fecha: fechaFmt,
      hora: horaFmt,
      duracion: turno.duracion_min,
      modalidad: turno.modalidad,
      medioPago,
      monto: pago?.monto,
      moneda: pago?.moneda,
      referencia: pago?.referencia,
      meetLink,
      tipoPropio: !!nombreTipoPropio,
      gcalUrl,
    }),
    profesional: { nombre: profile.nombre, apellido: profile.apellido, email: profile.email ?? null },
  })

  // Logueo en email_log separado del envío en sí — mismo patrón defensivo que
  // bloquear-trials/route.ts: si el insert falla, no debe tumbar un mail que
  // ya salió con éxito.
  try {
    await supabase.from('email_log').insert({
      terapeuta_id: terapeutaId,
      tipo: 'confirmacion_turno',
      asunto,
      brevo_message_id: messageId,
      paciente_id: turno.paciente_id,
      turno_id: turnoId,
      destinatario_email: destinatario,
    })
  } catch (err) {
    console.error('[enviarEmailConfirmacionTurno] error registrando email_log:', err)
  }
}

// Punto único de entrada para "un turno quedó confirmado" en los 3 caminos de
// booking público (crear sin pago, confirmar-transferencia, confirmar con MP).
// Secuencial a propósito, no Promise.allSettled: el email necesita el meetLink
// que produce la sync de Calendar, así que Calendar va primero. Cada mitad
// tiene su propio try/catch — si Calendar falla, el email se manda igual (sin
// meetLink, ya que el insert nunca se hizo). Nunca lanza: un fallo acá no debe
// romper la respuesta HTTP del endpoint que llama, que ya tiene el turno
// confirmado en la base.
export async function finalizarReservaConfirmada(
  turnoId: string,
  terapeutaId: string,
  medioPago: MedioPago,
  pago: DatosPago = null,
  emailReserva: string | null = null,
): Promise<{
  calendarSync: boolean
  emailEnviado: boolean
  googleEventId: string | null
  meetLink: string | null
}> {
  let calendarSync = false
  let googleEventId: string | null = null
  let meetLink: string | null = null

  try {
    const resultado = await sincronizarTurnoCreado(turnoId, terapeutaId)
    if (resultado) {
      googleEventId = resultado.googleEventId
      meetLink = resultado.meetLink
    }
    calendarSync = true
  } catch (err) {
    console.error('[finalizarReservaConfirmada] error sincronizando Google Calendar:', err)
  }

  let emailEnviado = false
  try {
    await enviarEmailConfirmacionTurno(turnoId, terapeutaId, medioPago, pago, meetLink, emailReserva)
    emailEnviado = true
  } catch (err) {
    console.error('[finalizarReservaConfirmada] error enviando email de confirmación:', err)
  }

  return {
    calendarSync,
    emailEnviado,
    googleEventId,
    meetLink,
  }
}
