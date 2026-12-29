// Cola osde_outbox (Klia→OSDE): encolado idempotente + worker con claim
// atómico y backoff exponencial. La tabla ya existe en klia-staging (no se
// crea ninguna migración acá) con exactamente estas columnas: id,
// osde_turno_id (FK osde_turnos), tipo ('cancelar'|'presentismo'), payload
// jsonb, estado ('pendiente'|'enviado'|'error'), intentos,
// proximo_intento_at, ultimo_error, enviado_at, created_at, updated_at,
// unique (osde_turno_id, tipo).

import { serviceClient } from '@/lib/supabase/service'
import { getOsdeConfig } from '@/lib/osde/config'
import { buildAppointmentResource } from '@/lib/osde/fhir-helpers'
import { SYSTEM_CANCELACION } from '@/lib/osde/insertarturno-parse'
import { reconstruirDatosOsdeTurno } from '@/lib/osde/reconstruir-appointment'
import { osdeCancelar, osdePresentismo, type ResultadoLlamadaOsde } from '@/lib/osde/client'

export type TipoOutbox = 'cancelar' | 'presentismo'

// Idempotente: si ya se mandó (estado='enviado'), no-op — nunca se
// re-notifica algo que OSDE ya confirmó. Si está 'pendiente' o 'error', el
// upsert lo deja 'pendiente' de nuevo con el payload nuevo (permite
// reencolar a mano un error ya resuelto).
export async function enqueueOsde(
  db: ReturnType<typeof serviceClient>,
  osdeTurnoId: string,
  tipo: TipoOutbox,
  payload: Record<string, unknown>,
): Promise<void> {
  const { data: existente, error: errSelect } = await db
    .from('osde_outbox')
    .select('id, estado')
    .eq('osde_turno_id', osdeTurnoId)
    .eq('tipo', tipo)
    .maybeSingle()
  if (errSelect) throw new Error('No se pudo leer osde_outbox')
  if (existente?.estado === 'enviado') return

  const { error } = await db.from('osde_outbox').upsert(
    {
      osde_turno_id: osdeTurnoId,
      tipo,
      payload,
      estado: 'pendiente',
      intentos: 0,
      proximo_intento_at: new Date().toISOString(),
      ultimo_error: null,
      enviado_at: null,
    },
    { onConflict: 'osde_turno_id,tipo' },
  )
  if (error) throw new Error('No se pudo encolar el evento OSDE')
}

// Backoff exponencial en segundos: 30, 60, 120, 240... con tope de 1 hora —
// intentos ya viene incrementado (1 = primer reintento después del envío
// original).
export function calcularBackoffSeg(intentos: number): number {
  const BASE_SEG = 30
  const TOPE_SEG = 60 * 60
  return Math.min(BASE_SEG * 2 ** Math.max(intentos - 1, 0), TOPE_SEG)
}

type FilaOutbox = { id: string; osde_turno_id: string; tipo: TipoOutbox; payload: Record<string, unknown>; intentos: number }

async function enviarUnaFila(
  db: ReturnType<typeof serviceClient>,
  fila: FilaOutbox,
  outboxMaxIntentos: number,
): Promise<'enviado' | 'reintentara' | 'error_definitivo'> {
  const reconstruido = await reconstruirDatosOsdeTurno(db, { osdeTurnoId: fila.osde_turno_id })
  if (!reconstruido.ok) {
    // Sin datos personales en ultimo_error — solo el código interno de la razón.
    await db.from('osde_outbox').update({ estado: 'error', ultimo_error: `No se pudo reconstruir el turno (${reconstruido.razon})` }).eq('id', fila.id)
    return 'error_definitivo'
  }
  const { osdeTurno, baseRespuesta } = reconstruido

  let resultadoLlamada: ResultadoLlamadaOsde
  if (fila.tipo === 'cancelar') {
    const motivo = typeof fila.payload?.motivo === 'string' ? fila.payload.motivo : 'prov'
    const body = buildAppointmentResource({
      ...baseRespuesta,
      status: 'cancelled',
      versionId: '2',
      cancelationReason: { system: SYSTEM_CANCELACION, code: motivo },
    })
    resultadoLlamada = await osdeCancelar(osdeTurno.osde_uuid, motivo, body)
  } else {
    const status = fila.payload?.status === 'noshow' ? 'noshow' : 'arrived'
    const body = buildAppointmentResource({ ...baseRespuesta, status, versionId: '3' })
    resultadoLlamada = await osdePresentismo(osdeTurno.osde_uuid, status, body)
  }

  if (resultadoLlamada.ok) {
    await db.from('osde_outbox').update({ estado: 'enviado', enviado_at: new Date().toISOString(), ultimo_error: null }).eq('id', fila.id)
    return 'enviado'
  }

  if (!resultadoLlamada.reintentable || fila.intentos >= outboxMaxIntentos) {
    await db.from('osde_outbox').update({ estado: 'error', ultimo_error: resultadoLlamada.mensaje }).eq('id', fila.id)
    return 'error_definitivo'
  }

  // Sigue 'pendiente' — proximo_intento_at ya quedó empujado por el claim
  // atómico de abajo, solo hace falta anotar el último error.
  await db.from('osde_outbox').update({ ultimo_error: resultadoLlamada.mensaje }).eq('id', fila.id)
  return 'reintentara'
}

const LOTE_MAXIMO = 50

export type ResultadoProcesarOutbox = { procesados: number; enviados: number; errores: number }

export async function processOutbox(
  dbInyectado?: ReturnType<typeof serviceClient>,
  outboxMaxIntentosInyectado?: number,
): Promise<ResultadoProcesarOutbox> {
  const db = dbInyectado ?? serviceClient()
  const outboxMaxIntentos = outboxMaxIntentosInyectado ?? (await getOsdeConfig()).outboxMaxIntentos

  const ahora = new Date().toISOString()
  const { data: candidatos, error: errCandidatos } = await db
    .from('osde_outbox')
    .select('id, intentos, proximo_intento_at')
    .eq('estado', 'pendiente')
    .lte('proximo_intento_at', ahora)
    .order('proximo_intento_at', { ascending: true })
    .limit(LOTE_MAXIMO)
  if (errCandidatos) throw new Error('No se pudo leer osde_outbox')

  let procesados = 0
  let enviados = 0
  let errores = 0

  for (const candidato of candidatos ?? []) {
    const nuevoIntento = candidato.intentos + 1
    const demoraSeg = calcularBackoffSeg(nuevoIntento)

    // Claim atómico: UPDATE ... WHERE estado='pendiente' RETURNING. No hay
    // un estado intermedio "procesando" en el enum de la tabla (solo
    // pendiente/enviado/error), así que `estado='pendiente'` solo no
    // alcanza como condición de carrera — dos corridas concurrentes
    // matchearían las dos (ninguna cambia `estado`). Por eso el WHERE
    // también exige el `proximo_intento_at` exacto que se leyó en el
    // SELECT de arriba: es un compare-and-swap — la primera que lo
    // actualiza le cambia el valor, así que la segunda ya no matchea y
    // `claimado` le sale null. El claim empuja proximo_intento_at (backoff)
    // e incrementa intentos ya mismo, así que si esta corrida se cae a
    // mitad de camino, el intento ya quedó contado y la fila no se
    // reintenta antes de que venza el backoff recién fijado.
    const { data: claimado, error: errClaim } = await db
      .from('osde_outbox')
      .update({ intentos: nuevoIntento, proximo_intento_at: new Date(Date.now() + demoraSeg * 1000).toISOString() })
      .eq('id', candidato.id)
      .eq('estado', 'pendiente')
      .eq('proximo_intento_at', candidato.proximo_intento_at)
      .select('id, osde_turno_id, tipo, payload, intentos')
      .maybeSingle()

    if (errClaim) {
      errores++
      continue
    }
    if (!claimado) continue // otra corrida ya lo reclamó

    procesados++
    try {
      const resultado = await enviarUnaFila(db, claimado as FilaOutbox, outboxMaxIntentos)
      if (resultado === 'enviado') enviados++
      else errores++
    } catch (err) {
      // Acá caen los errores que enviarUnaFila no atrapa — ej. si falta una
      // env var de OSDE (getEnvVar en client.ts tira antes de llegar a
      // hacer ningún fetch). Nunca más un catch mudo: se guarda el mensaje
      // (son mensajes propios de client.ts/reconstruir-appointment.ts, sin
      // tokens, secret, CUIT, DNI ni datos de Patient) y se respeta el
      // mismo límite de intentos que usa enviarUnaFila.
      errores++
      const mensaje = (err instanceof Error ? err.message : 'Error desconocido').slice(0, 300)
      console.error('[osde/outbox] error inesperado procesando una fila:', mensaje)
      const fila = claimado as FilaOutbox
      const update: { ultimo_error: string; estado?: 'error' } = { ultimo_error: mensaje }
      if (fila.intentos >= outboxMaxIntentos) update.estado = 'error'
      await db.from('osde_outbox').update(update).eq('id', fila.id)
    }
  }

  return { procesados, enviados, errores }
}
