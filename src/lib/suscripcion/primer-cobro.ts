// Los días de gracia son solo para renovaciones (mora.ts). Si falla el primer
// cobro, la suscripción se cancela y la cuenta vuelve a donde estaba.
//
// suscripciones.suscripcion_inicio queda en null hasta el primer pago aprobado:
// es la marca atómica para aplicar el plan y mandar "¡Pago recibido!" una vez.

import { enviarEmail, REMITENTE } from '@/lib/brevo'
import {
  emailPagoExitoso,
  emailPrimerCobroFallido,
  emailProcesandoPrimerCobro,
  emailSuscripcionCancelada,
  type AccesoTrasCancelar,
  type TrasPrimerCobroFallido,
} from '@/lib/email-templates'
import { accesoVencido, fechaMasLejana, formatFechaAcceso, PLANES_SIN_VENCIMIENTO } from '@/lib/suscripcion/acceso'
import { esCobrado, esFallido } from '@/lib/suscripcion/estados-pago'
import { buscarEstadosDePago, cancelarPreapproval, consultarFechaMP } from '@/lib/suscripcion/mp'
import { PLAN_NOMBRE } from '@/lib/suscripcion/planes-meta'
import type { serviceClient } from '@/lib/supabase/service'

type Db = ReturnType<typeof serviceClient>
type PlanPago = 'esencial' | 'profesional' | 'premium'

const PLAN_TRIAL = 'premium'
// Lo que tarda /procesar, como mucho, en terminar de cancelar la anterior.
const MARGEN_PROCESAR_MS = 2 * 60 * 1000

type Deps = {
  enviarEmail: typeof enviarEmail
  buscarEstadosDePago: typeof buscarEstadosDePago
  cancelarPreapproval: typeof cancelarPreapproval
  consultarFecha: typeof consultarFechaMP
}
export const depsPrimerCobro: Deps = {
  enviarEmail,
  buscarEstadosDePago,
  cancelarPreapproval,
  consultarFecha: consultarFechaMP,
}

const nombrePlan = (plan: string | null) => PLAN_NOMBRE[plan ?? ''] ?? plan ?? ''
const vigente = (fecha: string | null | undefined) => !!fecha && new Date(fecha).getTime() > Date.now()

// ── Contratación ────────────────────────────────────────────────────────────

type PerfilAlContratar = { estado_cuenta: string | null; plan: string | null; trial_fin: string | null }

// En trial, bonificado y gratis el plan cambia recién con el primer pago
// aprobado. El resto (cambio de plan, cuenta sin acceso) cambia al contratar.
export function cambiaAlContratar(perfil: PerfilAlContratar): boolean {
  if (perfil.estado_cuenta === 'trial') return !vigente(perfil.trial_fin)
  return !(perfil.estado_cuenta === 'activa' && PLANES_SIN_VENCIMIENTO.includes(perfil.plan ?? ''))
}

// Último paso de /procesar. El rechazo puede llegar mientras la ruta todavía
// está escribiendo, así que al final se vuelve a mirar la suscripción.
export async function aplicarContratacion(
  db: Db,
  perfil: PerfilAlContratar & { id: string; nombre: string | null; email: string | null },
  suscripcion: { id: string; plan: PlanPago },
  deps: Pick<Deps, 'enviarEmail'> = depsPrimerCobro,
): Promise<'ok' | 'rechazada'> {
  if (cambiaAlContratar(perfil)) {
    const { error } = await db
      .from('profiles')
      .update({ estado_cuenta: 'activa', plan: suscripcion.plan })
      .eq('id', perfil.id)
    if (error) throw error
  }

  const { data: sub, error } = await db
    .from('suscripciones')
    .select('id, terapeuta_id, estado, suscripcion_inicio')
    .eq('id', suscripcion.id)
    .maybeSingle()
  if (error) throw error

  if (sub?.estado === 'cancelled') {
    await restaurarCuenta(db, sub)
    return 'rechazada'
  }

  if (sub && !sub.suscripcion_inicio && perfil.email) {
    try {
      await deps.enviarEmail({
        destinatario: perfil.email,
        nombreDestinatario: perfil.nombre || perfil.email,
        asunto: 'Tu suscripción a Klia: estamos procesando el primer cobro',
        htmlContent: emailProcesandoPrimerCobro(perfil.nombre || perfil.email, nombrePlan(suscripcion.plan)),
      })
    } catch (err) {
      console.error('[primer-cobro] no se pudo enviar el email de alta', suscripcion.id, err)
    }
  }
  return 'ok'
}

// Prueba vencida con el primer cobro todavía en proceso: mantiene el acceso con
// el plan contratado. Devuelve ese plan, o null si no hay nada en proceso.
export async function activarSiEsperaCobro(db: Db, perfilId: string): Promise<PlanPago | null> {
  const { data: sub } = await db
    .from('suscripciones')
    .select('plan')
    .eq('terapeuta_id', perfilId)
    .eq('estado', 'authorized')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!sub) return null

  const { error } = await db
    .from('profiles')
    .update({ estado_cuenta: 'activa', plan: sub.plan })
    .eq('id', perfilId)
    .eq('estado_cuenta', 'trial')
  return error ? null : sub.plan
}

// ── Primer cobro aprobado ───────────────────────────────────────────────────

type PagoAprobado = { suscripcion_id: string; mp_preapproval_id: string; fecha_pago: string }

// Aplica el plan y manda "¡Pago recibido!", una sola vez por suscripción.
// Devuelve false si hay que volver a intentarlo.
export async function activarPrimerCobro(
  db: Db,
  pago: PagoAprobado,
  deps: Pick<Deps, 'enviarEmail' | 'consultarFecha'> = depsPrimerCobro,
): Promise<boolean> {
  try {
    const { data: sub, error } = await db
      .from('suscripciones')
      .select('id, terapeuta_id, estado, plan, modalidad, monto, suscripcion_inicio, suscripcion_fin, created_at')
      .eq('id', pago.suscripcion_id)
      .maybeSingle()
    if (error) throw error
    if (!sub || sub.suscripcion_inicio) return true

    const [{ data: perfil, error: errPerfil }, { data: otras, error: errOtras }] = await Promise.all([
      db
        .from('profiles')
        .select('id, nombre, email, estado_cuenta, plan, suscripcion_fin')
        .eq('id', sub.terapeuta_id)
        .maybeSingle(),
      db
        .from('suscripciones')
        .select('id, created_at')
        .eq('terapeuta_id', sub.terapeuta_id)
        .eq('estado', 'authorized')
        .neq('id', sub.id),
    ])
    if (errPerfil) throw errPerfil
    if (errOtras) throw errOtras
    if (!perfil) return true

    const mp = await deps.consultarFecha(pago.mp_preapproval_id)
    const fin = (mp.ok ? mp.fecha : null) ?? sub.suscripcion_fin ?? unMesDespues(pago.fecha_pago)

    const yaCancelada = sub.estado === 'cancelled'
    const reemplazada = yaCancelada
      ? (otras ?? []).length > 0
      : (otras ?? []).some((o) => o.created_at > sub.created_at)
    const eliminada = (perfil.estado_cuenta as string) === 'eliminada'
    // Con la suscripción ya cancelada, un plan sin vencimiento vale más que el
    // mes que se cobró.
    const conservaPlan = yaCancelada && PLANES_SIN_VENCIMIENTO.includes(perfil.plan)

    if (!reemplazada && !eliminada && !conservaPlan) {
      const { error: errActivar } = await db
        .from('profiles')
        .update({
          estado_cuenta: 'activa',
          plan: sub.plan,
          suscripcion_inicio: pago.fecha_pago,
          suscripcion_fin: yaCancelada ? fechaMasLejana(fin, perfil.suscripcion_fin) : fin,
        })
        .eq('id', perfil.id)
      if (errActivar) throw errActivar
    }

    const { data: reclamada, error: errReclamo } = await db
      .from('suscripciones')
      .update({ suscripcion_inicio: pago.fecha_pago, suscripcion_fin: fin, updated_at: new Date().toISOString() })
      .eq('id', sub.id)
      .is('suscripcion_inicio', null)
      .select('id')
      .maybeSingle()
    if (errReclamo) throw errReclamo
    if (!reclamada || eliminada) return true

    try {
      if (yaCancelada) {
        await deps.enviarEmail({
          destinatario: REMITENTE.email,
          nombreDestinatario: REMITENTE.name,
          asunto: 'Pago aprobado en una suscripción ya cancelada',
          htmlContent: `<p>Mercado Pago aprobó un cobro de una suscripción que ya estaba cancelada. ${reemplazada || conservaPlan ? 'La cuenta no cambió: revisar si corresponde devolverlo.' : `La cuenta tiene acceso hasta el ${formatFechaAcceso(fin)}.`}</p><p>Profesional: ${perfil.id}<br>Suscripción: ${sub.id}</p>`,
        })
      } else if (perfil.email) {
        await deps.enviarEmail({
          destinatario: perfil.email,
          nombreDestinatario: perfil.nombre || perfil.email,
          asunto: '¡Pago recibido! Tu suscripción a Klia está activa',
          htmlContent: emailPagoExitoso(
            perfil.nombre || perfil.email,
            nombrePlan(sub.plan),
            sub.modalidad === 'anual' ? 'Anual' : 'Mensual',
            sub.monto,
            formatFechaAcceso(fin),
          ),
        })
      }
    } catch (err) {
      console.error('[primer-cobro] no se pudo enviar el email del pago, se reintenta', sub.id, err)
      await db.from('suscripciones').update({ suscripcion_inicio: null }).eq('id', sub.id)
      return false
    }
    return true
  } catch (err) {
    console.error('[primer-cobro] no se pudo aplicar el primer pago', pago.suscripcion_id, err)
    return false
  }
}

function unMesDespues(fecha: string): string {
  const d = new Date(fecha)
  d.setMonth(d.getMonth() + 1)
  return d.toISOString()
}

// ── Primer cobro rechazado ──────────────────────────────────────────────────

export type SituacionCuenta =
  | { tipo: 'sin_cambios' }
  | { tipo: 'periodo'; hasta: string; plan: string | null }
  | { tipo: 'trial'; hasta: string }
  | { tipo: 'bloqueada' }

type Restauracion = {
  situacion: SituacionCuenta
  // null: cuenta de prueba, dada de baja o sin email.
  contacto: { email: string; nombre: string } | null
}

// Deja la cuenta como si la suscripción nunca hubiera existido. Idempotente.
export async function restaurarCuenta(db: Db, sub: { id: string; terapeuta_id: string }): Promise<Restauracion> {
  const [{ data: perfil, error: errPerfil }, { data: otras, error: errOtras }] = await Promise.all([
    db
      .from('profiles')
      .select('id, nombre, email, estado_cuenta, plan, trial_fin, suscripcion_fin, es_cuenta_prueba')
      .eq('id', sub.terapeuta_id)
      .maybeSingle(),
    db
      .from('suscripciones')
      .select('id, estado, plan, suscripcion_inicio, suscripcion_fin, mora_desde')
      .eq('terapeuta_id', sub.terapeuta_id)
      .neq('id', sub.id)
      .order('created_at', { ascending: false }),
  ])
  if (errPerfil) throw errPerfil
  if (errOtras) throw errOtras
  if (!perfil) return { situacion: { tipo: 'sin_cambios' }, contacto: null }

  const cuenta = perfil as unknown as PerfilCuenta
  if (cuenta.es_cuenta_prueba || cuenta.estado_cuenta === 'eliminada') {
    return { situacion: { tipo: 'sin_cambios' }, contacto: null }
  }
  const contacto = cuenta.email ? { email: cuenta.email, nombre: cuenta.nombre || cuenta.email } : null

  if ((otras ?? []).some((s) => s.estado === 'authorized') || PLANES_SIN_VENCIMIENTO.includes(cuenta.plan ?? '')) {
    return { situacion: { tipo: 'sin_cambios' }, contacto }
  }

  const aplicar = async (cambios: { estado_cuenta?: 'trial' | 'bloqueada'; plan?: PlanPago; suscripcion_fin?: string }) => {
    const { error } = await db
      .from('profiles')
      .update(cambios)
      .eq('id', cuenta.id)
      .in('estado_cuenta', ['activa', 'trial'])
    if (error) throw error
  }

  if (cuenta.estado_cuenta === 'activa') {
    const anterior = (otras ?? []).find((s) => s.estado === 'cancelled' && s.suscripcion_inicio)
    const hasta = fechaMasLejana(anterior?.suscripcion_fin, cuenta.suscripcion_fin)
    if (hasta && !accesoVencido(hasta) && !anterior?.mora_desde) {
      if (anterior) await aplicar({ plan: anterior.plan, suscripcion_fin: hasta })
      return { situacion: { tipo: 'periodo', hasta, plan: anterior?.plan ?? null }, contacto }
    }
  }

  if (['activa', 'trial'].includes(cuenta.estado_cuenta ?? '')) {
    if (cuenta.trial_fin && vigente(cuenta.trial_fin)) {
      if (cuenta.estado_cuenta === 'activa') await aplicar({ estado_cuenta: 'trial', plan: PLAN_TRIAL })
      return { situacion: { tipo: 'trial', hasta: cuenta.trial_fin }, contacto }
    }
    await aplicar({ estado_cuenta: 'bloqueada' })
  }
  return { situacion: { tipo: 'bloqueada' }, contacto }
}

type PerfilCuenta = {
  id: string
  nombre: string | null
  email: string | null
  estado_cuenta: string | null
  plan: string | null
  trial_fin: string | null
  suscripcion_fin: string | null
  es_cuenta_prueba: boolean | null
}

type SuscripcionSinCobrar = { id: string; terapeuta_id: string; plan: string | null }

// Cierra en la base una suscripción que nunca se cobró y ya está cancelada en
// MP. Solo quien gana el reclamo toca la cuenta y manda el email. Lanza si no se
// pudo completar, dejando la suscripción como estaba para reintentar.
export async function cerrarSinCobro(
  db: Db,
  sub: SuscripcionSinCobrar,
  motivo: 'rechazo' | 'cancelacion',
  deps: Pick<Deps, 'enviarEmail'> = depsPrimerCobro,
): Promise<SituacionCuenta | null> {
  const { data: antes, error: errAntes } = await db
    .from('suscripciones')
    .select('estado, suscripcion_inicio, suscripcion_fin, mora_desde')
    .eq('id', sub.id)
    .maybeSingle()
  if (errAntes) throw errAntes
  if (!antes || antes.estado === 'cancelled') return null

  const { data: reclamada, error } = await db
    .from('suscripciones')
    .update({
      estado: 'cancelled',
      suscripcion_inicio: null,
      suscripcion_fin: null,
      mora_desde: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sub.id)
    .neq('estado', 'cancelled')
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!reclamada) return null

  let restauracion: Restauracion
  try {
    restauracion = await restaurarCuenta(db, sub)
  } catch (err) {
    await db.from('suscripciones').update(antes).eq('id', sub.id)
    throw err
  }

  const { situacion, contacto } = restauracion
  if (contacto) {
    try {
      await deps.enviarEmail({
        destinatario: contacto.email,
        nombreDestinatario: contacto.nombre,
        asunto: motivo === 'rechazo' ? 'No pudimos cobrar tu suscripción a Klia' : 'Tu suscripción a Klia fue cancelada',
        htmlContent:
          motivo === 'rechazo'
            ? emailPrimerCobroFallido(contacto.nombre, nombrePlan(sub.plan), textoRechazo(situacion))
            : emailSuscripcionCancelada(contacto.nombre, textoCancelacion(situacion)),
      })
    } catch (err) {
      console.error('[primer-cobro] no se pudo enviar el email', sub.id, err)
    }
  }
  return situacion
}

function textoRechazo(s: SituacionCuenta): TrasPrimerCobroFallido {
  if (s.tipo === 'periodo') return { tipo: 'periodo', fecha: formatFechaAcceso(s.hasta), plan: s.plan && nombrePlan(s.plan) }
  if (s.tipo === 'trial') return { tipo: 'trial', fecha: formatFechaAcceso(s.hasta) }
  return s
}

function textoCancelacion(s: SituacionCuenta): AccesoTrasCancelar {
  if (s.tipo === 'periodo' || s.tipo === 'trial') return { tipo: 'hasta', fecha: formatFechaAcceso(s.hasta) }
  return { tipo: s.tipo === 'bloqueada' ? 'cortado' : 'sin_cambios' }
}

export type Cobros = { cobrada: boolean; pendiente: boolean; fallida: boolean }

// Lo registrado más lo que informa MP: un pago aprobado puede no estar guardado
// todavía. Lanza si no se pudo leer alguno de los dos.
export async function leerCobros(
  db: Db,
  sub: { id: string; mp_preapproval_id: string | null },
  buscar: typeof buscarEstadosDePago = buscarEstadosDePago,
): Promise<Cobros> {
  const { data, error } = await db.from('pagos_suscripcion').select('estado').eq('suscripcion_id', sub.id)
  if (error) throw error
  const guardados = ((data ?? []) as Array<{ estado: string }>).map((p) => p.estado)
  if (guardados.some(esCobrado)) return { cobrada: true, pendiente: false, fallida: false }

  const enMP = sub.mp_preapproval_id ? await buscar(sub.mp_preapproval_id) : []
  return {
    cobrada: enMP.some(esCobrado),
    // De lo pendiente manda MP: lo guardado puede haberse resuelto después.
    pendiente: enMP.some((e) => !esCobrado(e) && !esFallido(e)),
    fallida: [...guardados, ...enMP].some(esFallido),
  }
}

export type ResultadoPrimerCobro = 'no_aplica' | 'resuelto' | 'reintentar'

// La regla: suscripción sin ningún cobro, con un rechazo y nada pendiente. Nunca
// lanza. Si MP no responde o no se puede cancelar, no toca la cuenta.
export async function resolverPrimerCobroFallido(
  db: Db,
  suscripcionId: string,
  deps: Omit<Deps, 'consultarFecha'> = depsPrimerCobro,
): Promise<ResultadoPrimerCobro> {
  try {
    const { data: sub, error } = await db
      .from('suscripciones')
      .select('id, terapeuta_id, plan, estado, mp_preapproval_id, created_at')
      .eq('id', suscripcionId)
      .maybeSingle()
    if (error) throw error
    if (!sub || sub.estado === 'cancelled' || !sub.mp_preapproval_id) return 'no_aplica'

    const cobros = await leerCobros(db, sub, deps.buscarEstadosDePago)
    if (cobros.cobrada || cobros.pendiente || !cobros.fallida) return 'no_aplica'

    // /procesar todavía está cancelando la suscripción anterior: recién cuando
    // termine se sabe qué período conserva la cuenta.
    if (Date.now() - new Date(sub.created_at).getTime() < MARGEN_PROCESAR_MS) {
      const { data: otras, error: errOtras } = await db
        .from('suscripciones')
        .select('id')
        .eq('terapeuta_id', sub.terapeuta_id)
        .eq('estado', 'authorized')
        .neq('id', sub.id)
        .limit(1)
      if (errOtras) throw errOtras
      if ((otras ?? []).length > 0) return 'reintentar'
    }

    await deps.cancelarPreapproval(sub.mp_preapproval_id)
    await cerrarSinCobro(db, sub, 'rechazo', deps)
    return 'resuelto'
  } catch (err) {
    console.error('[primer-cobro] no se pudo resolver el primer cobro rechazado, se reintenta', suscripcionId, err)
    return 'reintentar'
  }
}
