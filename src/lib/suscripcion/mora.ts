// Gracia de dias_gracia_pago días y suspensión por cobro de suscripción
// rechazado.
//
// "En mora" = existen pagos 'rejected'/'cancelled' en pagos_suscripcion
// posteriores al último cobro de la suscripción. Sin ningún cobro previo no hay
// mora ni gracia: eso lo resuelve primer-cobro.ts. suscripciones.mora_desde guarda la fecha del
// más antiguo de esos rechazos — el reloj de gracia arranca ahí, no en el
// rechazo más reciente. Pasados dias_gracia_pago días sin que se acredite un
// pago nuevo, la cuenta se bloquea.
//
// evaluarMora() es idempotente y se llama tanto al registrar un pago como,
// sin pagos nuevos de por medio, en cada corrida del cron de conciliación —
// es la única forma de que el reloj de gracia siga corriendo día a día
// cuando MP no tiene nada nuevo que informar.
//
// Solo toca profiles (mail de aviso, bloqueo, reactivación) cuando la
// suscripción evaluada es la 'authorized' más reciente del usuario — una
// suscripción vieja (reemplazada por un upgrade/downgrade, ver
// api/suscripcion/procesar/route.ts) puede seguir entrando o saliendo de
// mora en sus propios datos históricos sin que eso afecte la cuenta real.
// Nunca afecta cuentas de prueba (es_cuenta_prueba).

import { enviarEmail } from '@/lib/brevo'
import { emailPagoFallido } from '@/lib/email-templates'
import { ESTADOS_COBRADOS, ESTADOS_FALLIDOS } from '@/lib/suscripcion/estados-pago'
import type { serviceClient } from '@/lib/supabase/service'

type Db = ReturnType<typeof serviceClient>
type EnviarEmailFn = typeof enviarEmail

const DIAS_GRACIA_DEFAULT = 7
const MS_POR_DIA = 24 * 60 * 60 * 1000

// configuracion_global es una tabla singleton (una sola fila, id=1) con
// columnas propias — no está tipada en Database, mismo patrón que
// pagos_suscripcion (ver también NuevaNotaForm.tsx para voz_duracion_max_segundos,
// que sigue este mismo esquema real). Exportada para que OPS (facturación)
// pueda calcular la misma fecha de suspensión que usa evaluarMora.
export async function obtenerDiasGracia(db: Db): Promise<number> {
  try {
    const { data } = await db
      .from('configuracion_global')
      .select('dias_gracia_pago')
      .eq('id', 1)
      .maybeSingle()
    const fila = data as { dias_gracia_pago: number | string } | null
    const valor = fila ? Number(fila.dias_gracia_pago) : NaN
    return Number.isFinite(valor) && valor > 0 ? valor : DIAS_GRACIA_DEFAULT
  } catch (err) {
    console.error('[evaluarMora] error leyendo dias_gracia_pago, se usa el default', err)
    return DIAS_GRACIA_DEFAULT
  }
}

// La suscripción que manda sobre el estado de la cuenta es la 'authorized'
// más reciente del usuario — nunca una vieja que quedó atrás tras un cambio
// de plan.
async function esLaAuthorizedMasReciente(db: Db, terapeutaId: string, suscripcionId: string): Promise<boolean> {
  const { data } = await db
    .from('suscripciones')
    .select('id')
    .eq('terapeuta_id', terapeutaId)
    .eq('estado', 'authorized')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data?.id === suscripcionId
}

// Primer pago rechazado/cancelado posterior al último cobro de esta suscripción
// — null si no hay mora, o si nunca se cobró.
async function buscarInicioDeMora(db: Db, suscripcionId: string): Promise<string | null> {
  const { data: ultimoCobro } = await db
    .from('pagos_suscripcion')
    .select('fecha_pago')
    .eq('suscripcion_id', suscripcionId)
    .in('estado', ESTADOS_COBRADOS)
    .order('fecha_pago', { ascending: false })
    .limit(1)
    .maybeSingle()

  const fechaUltimoCobro = (ultimoCobro as { fecha_pago: string } | null)?.fecha_pago
  if (!fechaUltimoCobro) return null

  const { data } = await db
    .from('pagos_suscripcion')
    .select('fecha_pago')
    .eq('suscripcion_id', suscripcionId)
    .in('estado', ESTADOS_FALLIDOS)
    .gt('fecha_pago', fechaUltimoCobro)
    .order('fecha_pago', { ascending: true })
    .limit(1)
    .maybeSingle()
  return (data as { fecha_pago: string } | null)?.fecha_pago ?? null
}

export async function evaluarMora(
  db: Db,
  suscripcionId: string,
  deps: { enviarEmail: EnviarEmailFn } = { enviarEmail },
): Promise<void> {
  try {
    const { data: sub } = await db
      .from('suscripciones')
      .select('id, terapeuta_id, mora_desde, estado, plan')
      .eq('id', suscripcionId)
      .maybeSingle()
    if (!sub) return
    // La mora queda como estaba al cancelar: MP puede anular después un cobro
    // pendiente, y eso no debe cortarle el acceso a quien ya había pagado.
    if (sub.estado === 'cancelled') return

    const inicioMora = await buscarInicioDeMora(db, suscripcionId)
    const enMora = inicioMora != null

    if (!enMora && !sub.mora_desde) return // nunca hubo mora, nada que hacer

    let entroEnMoraAhora = false
    let moraDesdeEfectivo = sub.mora_desde

    if (enMora && !sub.mora_desde) {
      // Reclamo atómico: solo si mora_desde sigue en null en este instante
      // (ninguna otra corrida en paralelo ya lo marcó).
      const { data: reclamado } = await db
        .from('suscripciones')
        .update({ mora_desde: inicioMora, updated_at: new Date().toISOString() })
        .eq('id', suscripcionId)
        .is('mora_desde', null)
        .select('id')
        .maybeSingle()

      if (reclamado) {
        entroEnMoraAhora = true
        moraDesdeEfectivo = inicioMora
      } else {
        const { data: actualizado } = await db
          .from('suscripciones')
          .select('mora_desde')
          .eq('id', suscripcionId)
          .maybeSingle()
        moraDesdeEfectivo = actualizado?.mora_desde ?? inicioMora
      }
    } else if (!enMora && sub.mora_desde) {
      await db
        .from('suscripciones')
        .update({ mora_desde: null, updated_at: new Date().toISOString() })
        .eq('id', suscripcionId)
      moraDesdeEfectivo = null
    }

    // A partir de acá, todo lo que sigue es exclusivamente para decidir si
    // esto afecta a profiles — nunca si no es la suscripción authorized
    // vigente del usuario.
    if (sub.estado !== 'authorized') return
    const esVigente = await esLaAuthorizedMasReciente(db, sub.terapeuta_id, suscripcionId)
    if (!esVigente) return

    const { data: perfil } = await db
      .from('profiles')
      .select('nombre, email, es_cuenta_prueba, estado_cuenta')
      .eq('id', sub.terapeuta_id)
      .maybeSingle()
    if (!perfil) return
    const datosPerfil = perfil as { nombre: string; email: string; es_cuenta_prueba: boolean; estado_cuenta: string }
    if (datosPerfil.es_cuenta_prueba) return

    if (!moraDesdeEfectivo) {
      if (datosPerfil.estado_cuenta === 'bloqueada') {
        await db.from('profiles').update({ estado_cuenta: 'activa' }).eq('id', sub.terapeuta_id)
      }
      return
    }

    const diasGracia = await obtenerDiasGracia(db)
    const limiteMs = new Date(moraDesdeEfectivo).getTime() + diasGracia * MS_POR_DIA

    if (entroEnMoraAhora && datosPerfil.email) {
      const fechaLimiteFormateada = new Date(limiteMs).toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
      try {
        await deps.enviarEmail({
          destinatario: datosPerfil.email,
          nombreDestinatario: datosPerfil.nombre ?? datosPerfil.email,
          asunto: 'No pudimos cobrar tu suscripción a Klia',
          htmlContent: emailPagoFallido(datosPerfil.nombre ?? datosPerfil.email, sub.plan ?? 'Premium', fechaLimiteFormateada),
        })
      } catch (err) {
        // Sin esto, mora_desde ya quedó marcada y el cron nunca vuelve a
        // intentar avisar — entroEnMoraAhora solo es true una vez, en la
        // corrida que hace el reclamo atómico. Se revierte a null para que
        // la próxima corrida la vuelva a reclamar y reintente el mail.
        console.error('[evaluarMora] error al enviar el aviso de mora, se revierte mora_desde para reintentar', suscripcionId, err)
        await db.from('suscripciones').update({ mora_desde: null, updated_at: new Date().toISOString() }).eq('id', suscripcionId)
        return
      }
    }

    if (Date.now() >= limiteMs && datosPerfil.estado_cuenta !== 'bloqueada') {
      await db.from('profiles').update({ estado_cuenta: 'bloqueada' }).eq('id', sub.terapeuta_id)
    }
  } catch (err) {
    console.error('[evaluarMora] error inesperado', suscripcionId, err)
  }
}
