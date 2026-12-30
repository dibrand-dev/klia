// Aplica en la base la regla de acceso.ts. La consulta a Mercado Pago siempre
// llega por parámetro: el layout del dashboard no la pasa, así que nunca la hace.

import { enviarEmail, REMITENTE } from '@/lib/brevo'
import { emailSuscripcionCancelada, type AccesoTrasCancelar } from '@/lib/email-templates'
import {
  decidirAcceso,
  formatFechaAcceso,
  PLANES_SIN_VENCIMIENTO,
  type DecisionAcceso,
  type RespuestaMP,
} from '@/lib/suscripcion/acceso'
import type { buscarEstadosDePago } from '@/lib/suscripcion/mp'
import { cerrarSinCobro, leerCobros, restaurarCuenta } from '@/lib/suscripcion/primer-cobro'
import type { serviceClient } from '@/lib/supabase/service'

type Db = ReturnType<typeof serviceClient>
type EnviarEmailFn = typeof enviarEmail
type ConsultarMP = (preapprovalId: string | null) => Promise<RespuestaMP>

type SuscripcionAcceso = {
  id: string
  mp_preapproval_id: string | null
  suscripcion_fin: string | null
  mora_desde: string | null
}

export type PerfilAcceso = {
  id: string
  estado_cuenta: string | null
  plan: string | null
  suscripcion_fin: string | null
}

type Resolucion = { decision: DecisionAcceso; finNuevo: string | null }

// Consulta a MP solo si con lo guardado no alcanza: falta la fecha de la
// suscripción o ya venció.
async function resolver(sub: SuscripcionAcceso, perfil: PerfilAcceso, consultarMP?: ConsultarMP): Promise<Resolucion> {
  const guardado = {
    moraDesde: sub.mora_desde,
    finSuscripcion: sub.suscripcion_fin,
    finPerfil: perfil.suscripcion_fin,
  }
  const decision = decidirAcceso(guardado)
  const alcanza = decision.accion === 'mantener' && sub.suscripcion_fin != null
  if (!consultarMP || sub.mora_desde || alcanza) return { decision, finNuevo: null }

  const mp = await consultarMP(sub.mp_preapproval_id)
  const conMP = decidirAcceso({ ...guardado, mp })
  if (conMP.accion === 'gracia') return { decision: conMP, finNuevo: conMP.base }
  return { decision: conMP, finNuevo: mp.ok ? mp.fecha : null }
}

async function guardarGracia(db: Db, perfilId: string, decision: DecisionAcceso) {
  if (decision.accion !== 'gracia') return
  const { error } = await db.from('profiles').update({ suscripcion_fin: decision.hasta }).eq('id', perfilId)
  if (error) throw error
}

async function avisarSinFecha(suscripcionId: string, perfilId: string, enviar: EnviarEmailFn) {
  console.error('[suscripcion] cancelada sin fecha de vencimiento, se mantiene el acceso', suscripcionId)
  try {
    await enviar({
      destinatario: REMITENTE.email,
      nombreDestinatario: REMITENTE.name,
      asunto: 'Suscripción cancelada sin fecha de vencimiento',
      htmlContent: `<p>No pudimos obtener de Mercado Pago hasta cuándo pagó este profesional. Mantiene el acceso hasta que se cargue la fecha en OPS → Prestadores → Fin de suscripción.</p><p>Profesional: ${perfilId}<br>Suscripción: ${suscripcionId}</p>`,
    })
  } catch (err) {
    console.error('[suscripcion] no se pudo avisar la cancelación sin fecha', suscripcionId, err)
  }
}

export type PlanCancelacion = {
  sub: SuscripcionAcceso & { terapeuta_id: string; plan: string | null }
  perfil: PerfilAcceso & { nombre: string | null; email: string | null }
  otraAuthorized: boolean
  resolucion: Resolucion | null // null: la cancelación no cambia el acceso
  // Nunca se cobró: no hay período pago que respetar (ver primer-cobro.ts).
  sinCobro: 'rechazo' | 'cancelacion' | null
}

// Separado de aplicarCancelacion porque la app tiene que obtener la fecha
// antes de cancelar en Mercado Pago.
export async function prepararCancelacion(
  db: Db,
  suscripcionId: string,
  consultarMP: ConsultarMP,
  buscarEstados?: typeof buscarEstadosDePago,
): Promise<PlanCancelacion | null> {
  const { data: sub, error: errSub } = await db
    .from('suscripciones')
    .select('id, terapeuta_id, plan, estado, mp_preapproval_id, suscripcion_inicio, suscripcion_fin, mora_desde')
    .eq('id', suscripcionId)
    .maybeSingle()
  if (errSub) throw errSub
  if (!sub) return null

  let sinCobro: PlanCancelacion['sinCobro'] = null
  if (!sub.suscripcion_inicio) {
    if (sub.estado === 'cancelled') return null // ya la cerró primer-cobro.ts
    const cobros = await leerCobros(db, sub, buscarEstados)
    if (!cobros.cobrada) sinCobro = cobros.fallida ? 'rechazo' : 'cancelacion'
  }

  const [{ data: perfil, error: errPerfil }, { data: otras, error: errOtras }] = await Promise.all([
    db
      .from('profiles')
      .select('id, estado_cuenta, plan, suscripcion_fin, nombre, email')
      .eq('id', sub.terapeuta_id)
      .maybeSingle(),
    db
      .from('suscripciones')
      .select('id')
      .eq('terapeuta_id', sub.terapeuta_id)
      .eq('estado', 'authorized')
      .neq('id', sub.id)
      .limit(1),
  ])
  if (errPerfil) throw errPerfil
  if (errOtras) throw errOtras
  if (!perfil) return null

  const otraAuthorized = (otras?.length ?? 0) > 0
  let resolucion: Resolucion | null = null
  if (!sinCobro && !otraAuthorized && !PLANES_SIN_VENCIMIENTO.includes(perfil.plan ?? '')) {
    if (perfil.estado_cuenta === 'activa') resolucion = await resolver(sub, perfil, consultarMP)
    // Ya no tenía acceso: cancelar no se lo devuelve.
    if (perfil.estado_cuenta === 'bloqueada') resolucion = { decision: { accion: 'cortar' }, finNuevo: null }
  }

  return { sub, perfil, otraAuthorized, resolucion, sinCobro }
}

// Idempotente: la app y el webhook de MP llegan por la misma cancelación, y
// solo el primero que marca la fila cambia la cuenta y manda el email.
export async function aplicarCancelacion(
  db: Db,
  { sub, perfil, otraAuthorized, resolucion, sinCobro }: PlanCancelacion,
  deps: { enviarEmail: EnviarEmailFn } = { enviarEmail },
): Promise<{ accesoHasta: string | null }> {
  if (sinCobro) {
    const situacion = await cerrarSinCobro(db, sub, sinCobro, deps)
    return { accesoHasta: situacion?.tipo === 'periodo' || situacion?.tipo === 'trial' ? situacion.hasta : null }
  }

  const decision = resolucion?.decision
  const accesoHasta = decision?.accion === 'mantener' || decision?.accion === 'gracia' ? decision.hasta : null

  if (decision) await guardarGracia(db, perfil.id, decision)

  const { data: reclamada, error } = await db
    .from('suscripciones')
    .update({
      estado: 'cancelled',
      updated_at: new Date().toISOString(),
      ...(resolucion?.finNuevo ? { suscripcion_fin: resolucion.finNuevo } : {}),
    })
    .eq('id', sub.id)
    .neq('estado', 'cancelled')
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!reclamada) return { accesoHasta }

  if (decision?.accion === 'cortar') {
    const { error: errCorte } = await db
      .from('profiles')
      .update({ estado_cuenta: 'cancelada' })
      .eq('id', perfil.id)
      .in('estado_cuenta', ['activa', 'bloqueada'])
    if (errCorte) throw errCorte
  }
  if (decision?.accion === 'sin_fecha') await avisarSinFecha(sub.id, perfil.id, deps.enviarEmail)

  // Cambio de plan (queda otra vigente) o baja de cuenta, que tiene su email.
  if (otraAuthorized || perfil.estado_cuenta === 'eliminada' || !perfil.email) return { accesoHasta }

  let acceso: AccesoTrasCancelar = { tipo: 'sin_cambios' }
  if (accesoHasta) acceso = { tipo: 'hasta', fecha: formatFechaAcceso(accesoHasta) }
  else if (decision?.accion === 'cortar') acceso = { tipo: 'cortado' }
  else if (decision?.accion === 'sin_fecha') acceso = { tipo: 'sin_fecha' }

  try {
    await deps.enviarEmail({
      destinatario: perfil.email,
      nombreDestinatario: perfil.nombre ?? perfil.email,
      asunto: 'Tu suscripción a Klia fue cancelada',
      htmlContent: emailSuscripcionCancelada(perfil.nombre ?? perfil.email, acceso),
    })
  } catch (err) {
    console.error('[suscripcion] no se pudo enviar el email de cancelación', sub.id, err)
  }

  return { accesoHasta }
}

// Corta la cuenta si su suscripción cancelada ya venció. Devuelve true solo si
// la cortó; ante un error de lectura no toca nada. Solo aplica a cuentas
// activas con una suscripción cancelada y ninguna authorized — nunca a
// bonificadas, gratis o manuales.
export async function cortarSiVencio(
  db: Db,
  perfil: PerfilAcceso,
  consultarMP?: ConsultarMP,
  deps: { enviarEmail: EnviarEmailFn } = { enviarEmail },
): Promise<boolean> {
  if (perfil.estado_cuenta !== 'activa' || PLANES_SIN_VENCIMIENTO.includes(perfil.plan ?? '')) return false

  try {
    const { data: subs, error } = await db
      .from('suscripciones')
      .select('id, estado, mp_preapproval_id, suscripcion_inicio, suscripcion_fin, mora_desde')
      .eq('terapeuta_id', perfil.id)
      .order('created_at', { ascending: false })
    if (error) throw error
    if (!subs || subs.some((s) => s.estado === 'authorized')) return false
    const canceladas = subs.filter((s) => s.estado === 'cancelled')
    if (canceladas.length === 0) return false

    // Las que nunca se cobraron no dan ningún período. Si no hay otra, la cuenta
    // quedó activa por un cierre a medias: se termina acá.
    const sub = canceladas.find((s) => s.suscripcion_inicio || s.suscripcion_fin)
    if (!sub) {
      const { situacion } = await restaurarCuenta(db, { id: canceladas[0].id, terapeuta_id: perfil.id })
      return situacion.tipo === 'bloqueada'
    }

    const { decision, finNuevo } = await resolver(sub, perfil, consultarMP)

    if (finNuevo && finNuevo !== sub.suscripcion_fin) {
      await db.from('suscripciones').update({ suscripcion_fin: finNuevo }).eq('id', sub.id)
    }
    await guardarGracia(db, perfil.id, decision)
    if (decision.accion === 'sin_fecha' && consultarMP) await avisarSinFecha(sub.id, perfil.id, deps.enviarEmail)
    if (decision.accion !== 'cortar') return false

    const { data: cortada, error: errCorte } = await db
      .from('profiles')
      .update({ estado_cuenta: 'cancelada' })
      .eq('id', perfil.id)
      .eq('estado_cuenta', 'activa')
      .select('id')
      .maybeSingle()
    if (errCorte) throw errCorte
    return !!cortada
  } catch (err) {
    console.error('[suscripcion] error revisando el vencimiento del acceso', perfil.id, err)
    return false
  }
}

// Paso diario del cron: revisa todas las cuentas activas con alguna
// suscripción cancelada. Devuelve cuántas cortó.
export async function cortarVencidas(
  db: Db,
  consultarMP: ConsultarMP,
  deps: { enviarEmail: EnviarEmailFn } = { enviarEmail },
): Promise<number> {
  const { data: canceladas, error } = await db.from('suscripciones').select('terapeuta_id').eq('estado', 'cancelled')
  if (error) throw error
  const ids = Array.from(new Set((canceladas ?? []).map((s) => s.terapeuta_id)))
  if (ids.length === 0) return 0

  const { data: perfiles, error: errPerfiles } = await db
    .from('profiles')
    .select('id, estado_cuenta, plan, suscripcion_fin')
    .in('id', ids)
    .eq('estado_cuenta', 'activa')
  if (errPerfiles) throw errPerfiles

  let cortadas = 0
  for (const perfil of perfiles ?? []) {
    if (await cortarSiVencio(db, perfil, consultarMP, deps)) cortadas++
  }
  return cortadas
}
