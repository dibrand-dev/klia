import { construirLinkReservaPublica } from '@/lib/urls'

// contactoProfesional solo se pasa en mails dirigidos a un PACIENTE — cambia
// el footer para que apunte a responder el mail (que llega al profesional
// vía replyTo de enviarEmailPaciente) en vez de a hola@klia.com.ar, que el
// paciente no tiene por qué conocer ni usar.
function baseTemplate(contenido: string, titulo?: string, contactoProfesional?: { nombre: string; email: string }): string {
  const footerContacto = contactoProfesional
    ? `Para consultas, respondé este correo: le llega a ${contactoProfesional.nombre} (${contactoProfesional.email}).`
    : `<a href="https://app.klia.com.ar" target="_blank" style="color:#001a48;text-decoration:none;font-weight:600;">app.klia.com.ar</a>
        &nbsp;&nbsp;·&nbsp;&nbsp;
        <a href="mailto:hola@klia.com.ar" style="color:#001a48;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>`
  const footerReceptor = contactoProfesional
    ? `Recibís este mail porque sos paciente de ${contactoProfesional.nombre}.`
    : 'Recibís este mail porque tenés una cuenta activa en Klia.'

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="es">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${titulo || 'Klia'}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#ffffff;">
  <tr><td align="center" style="padding:32px 16px 48px 16px;">

    <!-- Logo above card -->
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;">
      <tr><td align="center" style="padding:8px 0 24px 0;">
        <a href="https://app.klia.com.ar" target="_blank" style="text-decoration:none;border:0;">
          <img src="https://app.klia.com.ar/logo-email.png" width="160" height="80" alt="Klia"
               style="display:block;width:160px;height:auto;max-width:160px;border:0;outline:none;" />
        </a>
      </td></tr>
    </table>

    <!-- Main card -->
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600"
           style="max-width:600px;width:100%;background-color:#ffffff;border-radius:14px;box-shadow:0 1px 2px rgba(0,26,72,0.04),0 8px 24px rgba(0,26,72,0.06);overflow:hidden;">
      <tr>
        <td height="4" style="height:4px;line-height:4px;font-size:0;background-color:#001a48;background-image:linear-gradient(90deg,#001a48 0%,#002d72 50%,#2563EB 100%);">&nbsp;</td>
      </tr>
      <tr><td style="padding:48px 48px 40px 48px;">${contenido}</td></tr>
    </table>

    <!-- Footer -->
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;">
      <tr><td align="center" style="padding:28px 24px 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#6b7180;">
        ${footerContacto}
      </td></tr>
      <tr><td align="center" style="padding:6px 24px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#8a90a0;">
        © 2026 Klia Health Tech. Todos los derechos reservados.
      </td></tr>
      <tr><td align="center" style="padding:4px 24px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#8a90a0;">
        ${footerReceptor}
      </td></tr>
    </table>

  </td></tr>
</table>
</body>
</html>`
}

function icon(emoji: string, bgColor: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto;">
  <tr>
    <td align="center" width="72" height="72" style="width:72px;height:72px;background-color:${bgColor};border-radius:36px;text-align:center;vertical-align:middle;font-size:34px;line-height:72px;">
      ${emoji}
    </td>
  </tr>
</table>`
}

function h1(text: string): string {
  return `<h1 style="margin:24px 0 0;padding:0;font-family:Arial,Helvetica,sans-serif;font-size:24px;line-height:1.25;font-weight:700;color:#001a48;letter-spacing:-0.4px;text-align:center;">${text}</h1>`
}

function para(text: string): string {
  return `<p style="margin:20px 0 0;padding:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#444651;text-align:center;">${text}</p>`
}

function infoBox(content: string, bg: string, border: string, color: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:${bg};border-radius:10px;border-left:3px solid ${border};margin-top:28px;">
  <tr><td style="padding:16px 20px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.55;color:${color};">${content}</td></tr>
</table>`
}

function cta(text: string, url: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:32px auto 0;">
  <tr>
    <td align="center" bgcolor="#001a48" style="background-color:#001a48;background-image:linear-gradient(90deg,#001a48 0%,#002d72 100%);border-radius:12px;">
      <a href="${url}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${text}</a>
    </td>
  </tr>
</table>`
}

function help(text: string): string {
  return `<p style="margin:20px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.55;color:#7a7f8a;text-align:center;">${text}</p>`
}

export function emailConfirmacionCuenta(nombre: string, urlConfirmacion: string): string {
  return baseTemplate(`
    ${icon('✉️', '#eff6ff')}
    ${h1('Confirmá tu cuenta')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, gracias por registrarte en Klia.<br>Para activar tu cuenta hacé clic en el botón de abajo.`)}
    ${cta('Confirmar mi cuenta', urlConfirmacion)}
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:28px;border-top:1px solid #e8eaf0;">
      <tr><td style="padding:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#7a7f8a;text-align:center;">
        Si el botón no funciona, copiá y pegá este enlace:<br>
        <a href="${urlConfirmacion}" style="color:#2563EB;word-break:break-all;font-size:11px;">${urlConfirmacion}</a>
      </td></tr>
    </table>
  `, 'Confirmá tu cuenta — Klia')
}

export function emailBienvenida(nombre: string, diasPrueba: number): string {
  return baseTemplate(`
    ${icon('🎉', '#f0fdf4')}
    ${h1(`¡Bienvenido a Klia, ${nombre}!`)}
    ${para(`Tu cuenta está activa. Tenés <strong style="color:#2b2f38;">${diasPrueba} días de prueba gratuita</strong> con acceso completo a todas las funcionalidades.`)}
    ${infoBox(`
      <p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;color:#0f3a27;">¿Qué podés hacer en Klia?</p>
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1d4a36;">✓ &nbsp;Gestionar tu agenda y turnos online</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1d4a36;">✓ &nbsp;Llevar fichas clínicas de cada paciente</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1d4a36;">✓ &nbsp;Registrar pagos y liquidaciones de obras sociales</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1d4a36;">✓ &nbsp;Generar planillas de asistencia en PDF</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1d4a36;">✓ &nbsp;Interconsultas con colegas</td></tr>
      </table>
    `, '#e8f6ee', '#1f8a5b', '#1d4a36')}
    ${cta('Ir a mi consultorio', 'https://app.klia.com.ar/dashboard')}
    ${help('¿Tenés dudas? Escribinos a <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, '¡Bienvenido a Klia!')
}

export function emailTrialDia7(nombre: string): string {
  return baseTemplate(`
    ${icon('🎉', '#f0fdf4')}
    ${h1('Llevás una semana en Klia')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, ¿cómo te está yendo con tu consultorio?`)}
    ${para('Ya pasó una semana desde que empezaste tu prueba. Esperamos que Klia te esté ayudando a ahorrar tiempo.')}
    ${infoBox('💡&nbsp; Todavía te quedan <strong style="color:#0f3a27;">14 días</strong> para explorar todo lo que Klia tiene para ofrecerte — agenda, cobros, fichas clínicas y más.', '#e8f6ee', '#1f8a5b', '#1d4a36')}
    ${cta('Ver planes y contratar &rarr;', 'https://app.klia.com.ar/planes')}
    ${help('¿Tenés dudas? Escribinos a <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'Llevás una semana en Klia — Klia')
}

export function emailTrialDia14(nombre: string): string {
  return baseTemplate(`
    ${icon('📅', '#fff4d1')}
    ${h1('Te quedan 7 días de prueba')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, tu período de prueba gratuita vence en 7 días.`)}
    ${para('Hasta ahora pudiste usar todas las funcionalidades del Plan Premium. Para seguir gestionando tu consultorio sin interrupciones, elegí el plan que mejor se adapte a tu práctica.')}
    ${infoBox('💡&nbsp; El <strong style="color:#0f3a27;">Plan Esencial</strong> arranca desde <strong style="color:#0f3a27;">$15.000/mes</strong> — menos de lo que cobrás por una sesión.', '#e8f6ee', '#1f8a5b', '#1d4a36')}
    ${cta('Ver planes y contratar &rarr;', 'https://app.klia.com.ar/planes')}
    ${help('¿Tenés dudas sobre qué plan elegir? Escribinos a <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a> y te ayudamos.')}
  `, 'Te quedan 7 días de prueba — Klia')
}

export function emailTrialPorVencer(nombre: string, diasRestantes: number): string {
  return baseTemplate(`
    ${icon('⏰', '#fff4d1')}
    ${h1('Te quedan 3 días de prueba')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, tu prueba gratuita de Klia vence en <strong style="color:#d97706;">${diasRestantes} día${diasRestantes !== 1 ? 's' : ''}</strong>.`)}
    ${infoBox('Para seguir usando Klia sin interrupciones, elegí un plan antes de que venza el período de prueba. No perderás ningún dato ni configuración.', '#fffbeb', '#d97706', '#92400e')}
    ${cta('Ver planes y contratar &rarr;', 'https://app.klia.com.ar/planes')}
    ${help('¿Preguntas sobre los planes? <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'Te quedan 3 días de prueba — Klia')
}

export function emailTrialDia20(nombre: string): string {
  return baseTemplate(`
    ${icon('⏰', '#fff4d1')}
    ${h1('Mañana vence tu prueba')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, tu período de prueba de Klia <strong style="color:#dc2626;">vence mañana</strong>.`)}
    ${infoBox('⚠️&nbsp; Si no elegís un plan, perderás el acceso al día siguiente. Tus datos quedan guardados — podés reactivar cuando quieras.', '#fef2f2', '#dc2626', '#991b1b')}
    ${cta('Suscribirme ahora &rarr;', 'https://app.klia.com.ar/planes')}
    ${help('¿Necesitás ayuda para elegir? <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'Mañana vence tu prueba — Klia')
}

export function emailInactividadTrial(nombre: string): string {
  return baseTemplate(`
    ${icon('👋', '#eff6ff')}
    ${h1('¿Necesitás una mano con Klia?')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, notamos que hace unos días no entrás a tu cuenta.`)}
    ${para('Sabemos que armar el consultorio online lleva su tiempo — si te trabaste en algo o tenés alguna duda, queremos ayudarte a resolverlo, no venderte nada.')}
    ${infoBox('💬&nbsp; Coordiná una llamada corta con nosotros, o escribinos directo por WhatsApp — te acompañamos a terminar de configurar tu cuenta.', '#eff6ff', '#2563EB', '#1e3a8a')}
    ${cta('Agendar una llamada &rarr;', 'https://calendar.app.google/o1NGMJwLDPSpNrmH9')}
    ${help('¿Preferís WhatsApp? Escribinos a <a href="https://wa.me/5491165939115" style="color:#2563EB;text-decoration:none;font-weight:600;">+54 9 11 6593-9115</a>')}
  `, '¿Necesitás una mano con Klia? — Klia')
}

export function emailCuentaBloqueada(nombre: string): string {
  return baseTemplate(`
    ${icon('🔒', '#fef2f2')}
    ${h1('Tu cuenta está pausada')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, tu período de prueba gratuita de Klia venció y tu cuenta fue suspendida temporalmente.`)}
    ${infoBox('Tus datos están seguros. Para reactivar el acceso elegí un plan y tu consultorio quedará disponible de inmediato.', '#fef2f2', '#dc2626', '#991b1b')}
    ${cta('Reactivar mi cuenta', 'https://app.klia.com.ar/planes')}
    ${help('¿Necesitás ayuda? <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'Tu cuenta está pausada — Klia')
}

export function emailPagoExitoso(
  nombre: string,
  plan: string,
  modalidad: string,
  monto: number,
  proximoCobro: string
): string {
  const montoFormateado = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(monto)
  return baseTemplate(`
    ${icon('✅', '#f0fdf4')}
    ${h1('¡Pago confirmado!')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, confirmamos que recibimos tu pago. Tu suscripción a Klia está activa.`)}
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f7f9fb;border-radius:10px;margin-top:28px;">
      <tr><td style="padding:20px 24px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#7a7f8a;border-bottom:1px solid #e0e3e5;">Plan</td>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#001a48;text-align:right;border-bottom:1px solid #e0e3e5;">${plan}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#7a7f8a;border-bottom:1px solid #e0e3e5;">Modalidad</td>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#001a48;text-align:right;border-bottom:1px solid #e0e3e5;">${modalidad}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#7a7f8a;border-bottom:1px solid #e0e3e5;">Importe</td>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#001a48;text-align:right;border-bottom:1px solid #e0e3e5;">${montoFormateado}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#7a7f8a;">Próximo cobro</td>
            <td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#001a48;text-align:right;">${proximoCobro}</td>
          </tr>
        </table>
      </td></tr>
    </table>
    ${cta('Ir a mi consultorio', 'https://app.klia.com.ar/dashboard')}
    ${help('Podés gestionar tu suscripción en <a href="https://app.klia.com.ar/ajustes/suscripcion" style="color:#2563EB;text-decoration:none;font-weight:600;">Ajustes → Suscripción</a>')}
  `, '¡Pago confirmado! — Klia')
}

export function emailProcesandoPrimerCobro(nombre: string, plan: string): string {
  return baseTemplate(`
    ${icon('⏳', '#eff6ff')}
    ${h1('Tu suscripción está en marcha')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, registramos tu suscripción al plan <strong style="color:#2b2f38;">${plan}</strong> y estamos procesando el primer cobro. Te avisamos por email apenas se confirme.`)}
    ${cta('Ir a mi consultorio', 'https://app.klia.com.ar/dashboard')}
    ${help('Podés gestionar tu suscripción en <a href="https://app.klia.com.ar/ajustes/suscripcion" style="color:#2563EB;text-decoration:none;font-weight:600;">Ajustes → Suscripción</a>')}
  `, 'Estamos procesando el primer cobro — Klia')
}

export type TrasPrimerCobroFallido =
  | { tipo: 'periodo'; fecha: string; plan: string | null }
  | { tipo: 'trial'; fecha: string }
  | { tipo: 'sin_cambios' }
  | { tipo: 'bloqueada' }

export function emailPrimerCobroFallido(nombre: string, plan: string, cuenta: TrasPrimerCobroFallido): string {
  let textoCuenta: string
  switch (cuenta.tipo) {
    case 'periodo':
      textoCuenta = `Conservás ${cuenta.plan ? `tu plan ${cuenta.plan}` : 'tu acceso'} hasta el <strong>${cuenta.fecha}</strong>, la fecha que ya está paga. La renovación automática quedó cancelada: para seguir usando Klia después de ese día, elegí un plan.`
      break
    case 'trial':
      textoCuenta = `Tu período de prueba sigue activo hasta el <strong>${cuenta.fecha}</strong>. Para seguir después de ese día, elegí un plan.`
      break
    case 'sin_cambios':
      textoCuenta = 'Tu plan actual no cambia.'
      break
    case 'bloqueada':
      textoCuenta = 'Tu cuenta quedó pausada, pero todos tus datos se conservan. Para volver a usarla, elegí un plan.'
      break
  }

  return baseTemplate(`
    ${icon('⚠️', '#fffbeb')}
    ${h1('No pudimos cobrar tu suscripción')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, el primer cobro de tu plan <strong style="color:#2b2f38;">${plan}</strong> fue rechazado, así que cancelamos esa suscripción. No vamos a volver a intentar el cobro.`)}
    ${infoBox(textoCuenta, '#fffbeb', '#d97706', '#92400e')}
    ${cta('Elegir un plan', 'https://app.klia.com.ar/planes')}
    ${help('¿Necesitás ayuda? <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'No pudimos cobrar tu suscripción a Klia')
}

export function emailDatosFacturacion({ nombre }: { nombre: string }): string {
  return baseTemplate(`
    ${icon('🧾', '#eff6ff')}
    ${h1('Completá tus datos de facturación')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, gracias por tu suscripción a Klia.`)}
    ${para('Para poder emitirte la factura necesitamos que completes tu CUIT, tu condición frente al IVA y tu razón social.')}
    ${cta('Cargar mis datos', 'https://app.klia.com.ar/ajustes')}
    ${help('Podés completarlos cuando quieras en Ajustes → Perfil profesional.')}
  `, 'Completá tus datos de facturación — Klia')
}

// fechaLimite solo se pasa cuando la cuenta acaba de entrar en mora (ver
// src/lib/suscripcion/mora.ts) — ahí sí sabemos desde cuándo corre la
// gracia y hasta cuándo. La rama 'paused' del webhook de MP no tiene esa
// fecha (MP ya pausó la suscripción, no hay gracia que ofrecer) y conserva
// el texto original.
export function emailPagoFallido(nombre: string, plan: string, fechaLimite?: string): string {
  return baseTemplate(`
    ${icon('⚠️', '#fffbeb')}
    ${h1(fechaLimite ? 'No pudimos cobrar tu suscripción' : 'No pudimos procesar tu pago')}
    ${para(
      fechaLimite
        ? `Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, no pudimos procesar el cobro de tu plan <strong style="color:#2b2f38;">${plan}</strong>. Vamos a reintentarlo. Si no se acredita antes del <strong style="color:#2b2f38;">${fechaLimite}</strong>, tu cuenta quedará suspendida.`
        : `Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, no pudimos procesar el pago de tu suscripción al plan <strong style="color:#2b2f38;">${plan}</strong>.`
    )}
    ${infoBox(`
      <p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;color:#92400e;">¿Qué podés hacer?</p>
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        <tr><td style="padding:3px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#92400e;">• &nbsp;Verificar que tu tarjeta tenga fondos suficientes</td></tr>
        <tr><td style="padding:3px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#92400e;">• &nbsp;Actualizar el método de pago desde tu cuenta de MercadoPago</td></tr>
        <tr><td style="padding:3px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#92400e;">• &nbsp;Contactarnos si el problema persiste</td></tr>
      </table>
    `, '#fffbeb', '#d97706', '#92400e')}
    ${cta('Gestionar suscripción', 'https://app.klia.com.ar/ajustes/suscripcion')}
    ${help('¿Necesitás ayuda? <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, fechaLimite ? 'No pudimos cobrar tu suscripción a Klia' : 'No pudimos procesar tu pago — Klia')
}

export function emailResumenCobros(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEspecialidad: string | null
  profesionalEmail: string
  mes: string
  sesiones: Array<{ fecha: string; duracion_min: number; monto: number | null; moneda: string; estado_pago: string }>
  totalMes: number
  yaAbonado: number
  saldoPendiente: number
  moneda: string
}): string {
  const fmt = (n: number) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n)
  const sym = params.moneda === 'USD' ? 'US$' : params.moneda === 'EUR' ? '€' : '$'
  const fmtAmt = (n: number) => `<span style="font-size:11px;color:#8A93A1;font-weight:500;margin-right:2px;">${sym}</span>${fmt(n)}&nbsp;${params.moneda}`

  const sesionesRows = params.sesiones.map(s => {
    const isBonif = s.estado_pago === 'bonificado'
    const sSym = s.moneda === 'USD' ? 'US$' : s.moneda === 'EUR' ? '€' : '$'
    const montoCell = s.monto != null
      ? `<span style="${isBonif ? 'color:#AEB5C0;text-decoration:line-through;' : ''}">${sSym}&nbsp;${fmt(s.monto)}&nbsp;${s.moneda}</span>${isBonif ? '&nbsp;<span style="display:inline-block;padding:1px 6px;border-radius:100px;background:#F3F4F6;color:#6b7280;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;">Bonificada</span>' : ''}`
      : '—'
    return `<tr>
      <td style="padding:11px 4px;border-bottom:1px solid #F1F3F6;font-family:'Courier New',Courier,monospace;font-size:12.5px;color:#1F2937;">${s.fecha}</td>
      <td style="padding:11px 4px;border-bottom:1px solid #F1F3F6;font-size:14px;color:#5B6472;">${s.duracion_min}&nbsp;min</td>
      <td style="padding:11px 4px;border-bottom:1px solid #F1F3F6;text-align:right;font-size:14px;font-weight:600;color:#1F2937;">${montoCell}</td>
    </tr>`
  }).join('')

  const contenido = `
    <p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:600;color:#0B1220;">Estimado/a ${params.pacienteNombre.split(' ')[0]},</p>
    <p style="margin:0 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:14.5px;line-height:1.6;color:#1F2937;">
      A continuación encontrará el detalle de sus sesiones del mes de <strong style="font-weight:600;color:#0B1220;">${params.mes}</strong>.
    </p>

    <p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#5B6472;letter-spacing:0.1em;text-transform:uppercase;padding-bottom:8px;border-bottom:1px solid #E7E9EE;">Detalle de sesiones</p>

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse;margin-bottom:24px;font-size:14px;">
      <thead>
        <tr>
          <th style="font-size:10.5px;font-weight:700;color:#8A93A1;text-transform:uppercase;letter-spacing:0.08em;text-align:left;padding:8px 4px;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;">Fecha</th>
          <th style="font-size:10.5px;font-weight:700;color:#8A93A1;text-transform:uppercase;letter-spacing:0.08em;text-align:left;padding:8px 4px;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;">Duración</th>
          <th style="font-size:10.5px;font-weight:700;color:#8A93A1;text-transform:uppercase;letter-spacing:0.08em;text-align:right;padding:8px 4px;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;">Monto</th>
        </tr>
      </thead>
      <tbody>
        ${sesionesRows || '<tr><td colspan="3" style="padding:16px 4px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Sin sesiones</td></tr>'}
      </tbody>
    </table>

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F6F7F9;border:1px solid #E7E9EE;border-radius:10px;margin-bottom:20px;">
      <tr><td style="padding:16px 18px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1F2937;">Total del mes</td>
            <td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#1F2937;text-align:right;">${fmtAmt(params.totalMes)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1F2937;">Ya abonado</td>
            <td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#10b981;text-align:right;">${fmtAmt(params.yaAbonado)}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;color:#0B1220;border-top:1px dashed #E7E9EE;margin-top:4px;">Saldo pendiente</td>
            <td style="padding:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;color:${params.saldoPendiente > 0 ? '#DC2626' : '#0B1220'};text-align:right;border-top:1px dashed #E7E9EE;">${fmtAmt(params.saldoPendiente)}</td>
          </tr>
        </table>
      </td></tr>
    </table>

    ${cta('Ver detalle online', 'https://app.klia.com.ar/cobros')}

    <p style="margin:24px 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1F2937;">
      Ante cualquier consulta no dude en comunicarse.
    </p>

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:28px;padding-top:20px;border-top:1px solid #E7E9EE;">
      <tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.7;color:#374151;">
        <strong style="font-size:15px;font-weight:700;color:#0B1220;">${params.profesionalNombre}</strong><br>
        ${params.profesionalEspecialidad ? `<span style="font-size:13px;color:#5B6472;">${params.profesionalEspecialidad}</span><br>` : ''}
        <a href="mailto:${params.profesionalEmail}" style="font-size:12.5px;color:#2563EB;text-decoration:none;">${params.profesionalEmail}</a>
      </td></tr>
    </table>
  `
  return baseTemplate(contenido, `Resumen de sesiones — ${params.mes}`, params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export type AccesoTrasCancelar =
  | { tipo: 'hasta'; fecha: string }
  | { tipo: 'cortado' }
  | { tipo: 'sin_fecha' }
  | { tipo: 'sin_cambios' }

export function emailSuscripcionCancelada(nombre: string, acceso: AccesoTrasCancelar): string {
  let textoAcceso: string
  switch (acceso.tipo) {
    case 'hasta':
      textoAcceso = `Vas a poder seguir usando Klia hasta el <strong style="color:#334155;">${acceso.fecha}</strong>. Después de esa fecha tu acceso quedará suspendido, pero todos tus datos se conservarán.`
      break
    case 'cortado':
      textoAcceso = 'Tu acceso quedó suspendido, pero todos tus datos se conservarán.'
      break
    case 'sin_fecha':
      textoAcceso = 'Tu acceso sigue activo hasta que termine el período que ya pagaste. Vas a ver la fecha en Ajustes → Cuenta y plan.'
      break
    case 'sin_cambios':
      textoAcceso = 'Tu acceso a Klia no cambia.'
      break
  }

  return baseTemplate(`
    ${icon('👋', '#f1f5f9')}
    ${h1('Tu suscripción fue cancelada')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, confirmamos la cancelación de tu suscripción a Klia.`)}
    ${infoBox(textoAcceso, '#f1f5f9', '#94a3b8', '#475569')}
    ${para('Si querés reactivar tu cuenta en el futuro, podés hacerlo desde Ajustes → Suscripción.<br>Lamentamos verte partir — si querés contarnos el motivo, escribinos.')}
    ${help('<a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'Tu suscripción fue cancelada — Klia')
}

export function emailCuentaEliminada(nombre: string): string {
  return baseTemplate(`
    ${icon('👋', '#f1f5f9')}
    ${h1('Tu cuenta fue dada de baja')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, confirmamos que tu cuenta de Klia fue dada de baja. Tu acceso quedó bloqueado de inmediato.`)}
    ${infoBox('Tus datos clínicos y de pagos se conservan por el plazo que exige la normativa vigente, según nuestra política de privacidad — no se eliminan de nuestros sistemas en este momento.', '#f1f5f9', '#94a3b8', '#475569')}
    ${para('Si querés reactivar tu cuenta o tenés alguna consulta, escribinos.')}
    ${help('<a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>')}
  `, 'Tu cuenta fue dada de baja — Klia')
}

export function emailInvitacionColaboradora(
  nombreProfesional: string,
  nombreColaboradora: string | null,
  urlInvitacion: string
): string {
  const saludo = nombreColaboradora ? `Hola ${nombreColaboradora}` : 'Hola'
  return baseTemplate(`
    ${icon('👋', '#eff6ff')}
    ${h1('Te invitaron a colaborar en Klia')}
    ${para(`${saludo}, <strong style="color:#2b2f38;font-weight:600;">${nombreProfesional}</strong> te invitó a colaborar como asistente en su consultorio dentro de Klia.`)}
    ${infoBox(`
      <p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;color:#1e3a8a;">Vas a poder:</p>
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1e3a8a;">✓ &nbsp;Dar de alta pacientes nuevos</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1e3a8a;">✓ &nbsp;Editar los datos de contacto de los pacientes</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1e3a8a;">✓ &nbsp;Crear, modificar y cancelar turnos en la agenda</td></tr>
        <tr><td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1e3a8a;">✓ &nbsp;Ver toda la información del consultorio</td></tr>
      </table>
    `, '#eff6ff', '#2563EB', '#1e3a8a')}
    ${para('Para activar tu acceso, elegí una contraseña.')}
    ${cta('Activar mi cuenta', urlInvitacion)}
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:28px;border-top:1px solid #e8eaf0;">
      <tr><td style="padding:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#7a7f8a;text-align:center;">
        Si el botón no funciona, copiá y pegá este enlace:<br>
        <a href="${urlInvitacion}" style="color:#2563EB;word-break:break-all;font-size:11px;">${urlInvitacion}</a>
      </td></tr>
    </table>
  `, `${nombreProfesional} te invitó a colaborar en Klia`)
}

// ── Payment flow templates ────────────────────────────────────────────

function sessionDetailBox(params: {
  fecha: string; hora: string; duracion: number; modalidad: string; monto: number; moneda: string
}): string {
  const modalidadLabel: Record<string, string> = {
    presencial: 'Presencial', videollamada: 'Videollamada', telefonica: 'Telefónica',
  }
  const montoFmt = params.monto.toLocaleString('es-AR')
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"
    style="background-color:#F6F7F9;border-radius:12px;border:1px solid #E7E9EE;margin-top:24px;">
    <tr><td style="padding:18px 20px;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
        <tr>
          <td style="font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#8A93A1;text-transform:uppercase;letter-spacing:0.06em;padding-bottom:14px;">Detalle de tu sesión</td>
        </tr>
        <tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:13.5px;color:#1F2937;padding:5px 0;border-bottom:1px solid #E7E9EE;">
          📅 <strong>Fecha:</strong> ${params.fecha}
        </td></tr>
        <tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:13.5px;color:#1F2937;padding:5px 0;border-bottom:1px solid #E7E9EE;">
          🕐 <strong>Horario:</strong> ${params.hora} hs · ${params.duracion} min
        </td></tr>
        <tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:13.5px;color:#1F2937;padding:5px 0;border-bottom:1px solid #E7E9EE;">
          📍 <strong>Modalidad:</strong> ${modalidadLabel[params.modalidad] ?? params.modalidad}
        </td></tr>
        <tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:#0B1220;padding:10px 0 4px;">
          💰 Total: $${montoFmt} ${params.moneda}
        </td></tr>
      </table>
    </td></tr>
  </table>`
}

function ctaMP(text: string, url: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:28px auto 0;">
  <tr>
    <td align="center" bgcolor="#009EE3" style="background-color:#009EE3;border-radius:12px;">
      <a href="${url}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${text}</a>
    </td>
  </tr>
</table>`
}

export function emailPagoSesionPendiente(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEspecialidad: string
  profesionalEmail: string | null
  fecha: string
  hora: string
  duracion: number
  modalidad: string
  monto: number
  moneda: string
  hash: string
  venceAt: string
  mensajePersonalizado: string
}): string {
  const appUrl = 'https://app.klia.com.ar'
  const payUrl = `${appUrl}/pagar/${params.hash}`
  // cobros_ventana_horas "Sin límite" (pagos/crear/route.ts) manda vence_at a
  // 10 años a futuro — nunca mostrarle al paciente una fecha límite falsa.
  const CINCO_ANIOS_MS = 5 * 365 * 24 * 3600 * 1000
  const sinLimite = new Date(params.venceAt).getTime() - Date.now() > CINCO_ANIOS_MS
  const venceFmt = new Date(params.venceAt).toLocaleString('es-AR', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  })
  return baseTemplate(`
    ${icon('🗓️', '#EFF4FF')}
    ${h1('Completá el pago para confirmar tu sesión')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, ${params.profesionalNombre}${params.profesionalEspecialidad ? ` (${params.profesionalEspecialidad})` : ''} agendó una sesión para vos.`)}
    ${sessionDetailBox(params)}
    ${ctaMP('Pagar sesión', payUrl)}
    ${infoBox(`${sinLimite ? '⏳ Completá el pago para confirmar tu lugar.' : `⏳ Tenés hasta el <strong style="color:#334155;">${venceFmt}</strong> para completar el pago y confirmar tu lugar.`}${params.mensajePersonalizado ? `<br><br>💬 Mensaje de tu profesional: <em>${params.mensajePersonalizado}</em>` : ''}`, '#FFF7ED', '#F59E0B', '#92400E')}
    ${help('¿Dudas o cambios? Respondé este correo.')}
  `, 'Confirmá tu sesión — Klia', params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailPagoSesionConfirmada(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail: string | null
  fecha: string
  hora: string
  duracion: number
  modalidad: string
  monto: number
  moneda: string
  meetLink?: string | null
}): string {
  const montoFmt = params.monto.toLocaleString('es-AR')
  const meetBlock = params.meetLink
    ? `<div style="margin:24px 0;text-align:center;">
        <a href="${params.meetLink}" style="display:inline-block;background:#1F4FD9;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          🎥 Unirse a la videollamada
        </a>
      </div>`
    : ''
  const videollamadaNote = params.modalidad === 'videollamada' && !params.meetLink
    ? '<br><br>📹 Tu profesional te enviará el link de videollamada antes de la sesión.'
    : ''
  return baseTemplate(`
    ${icon('✅', '#DCFCE7')}
    ${h1('¡Sesión confirmada!')}
    ${para(`Tu pago fue procesado correctamente. Tu sesión con <strong style="color:#2b2f38;font-weight:600;">${params.profesionalNombre}</strong> está confirmada.`)}
    ${sessionDetailBox(params)}
    ${meetBlock}
    ${infoBox(`✅ Pago de <strong style="color:#334155;">$${montoFmt} ${params.moneda}</strong> recibido correctamente.${videollamadaNote}`, '#F0FDF4', '#22C55E', '#166534')}
    ${help('¿Dudas o cambios? Respondé este correo.')}
  `, 'Sesión confirmada — Klia', params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailPagoRecibidoTurnoCancelado(params: {
  pacienteNombre: string
  fecha: string
  hora: string
  monto: number
  moneda: string
}): string {
  const montoFmt = params.monto.toLocaleString('es-AR')
  return baseTemplate(`
    ${icon('⚠️', '#FEF3C7')}
    ${h1('Pago recibido para un turno ya cancelado')}
    ${para(`Recibiste un pago de <strong style="color:#2b2f38;font-weight:600;">${params.moneda} ${montoFmt}</strong> de <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, correspondiente al turno del ${params.fecha} a las ${params.hora} hs, que ya estaba cancelado.`)}
    ${infoBox('Este pago quedó registrado en el sistema. Resolvelo directamente con el paciente (devolución o reprogramación).', '#FFFBEB', '#F59E0B', '#92400E')}
    ${help(`Dudas: <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>`)}
  `, 'Pago recibido — turno cancelado — Klia')
}

export function emailSobreturnoReservaPublica(params: {
  pacienteNombre: string
  fecha: string
  hora: string
}): string {
  return baseTemplate(`
    ${icon('⚠️', '#FFFBEB')}
    ${h1('Reserva online confirmada como sobreturno')}
    ${para(`<strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong> pagó y confirmó una sesión para el ${params.fecha} a las ${params.hora} hs, pero ese horario ya estaba ocupado por otro turno al momento de aprobarse el pago.`)}
    ${infoBox('El turno se creó igual, marcado como sobreturno, para no perder un pago ya realizado. Revisalo en tu Agenda y coordiná con los pacientes involucrados si hace falta.', '#FFFBEB', '#F59E0B', '#92400E')}
    ${help(`Dudas: <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>`)}
  `, 'Sobreturno por reserva online — Klia')
}

export function emailLimitePacientesReservaPublica(params: {
  pacienteNombre: string
  fecha: string
  hora: string
  monto: number | null
  moneda: string | null
}): string {
  const montoFmt = params.monto != null && params.moneda
    ? `${params.moneda} ${params.monto.toLocaleString('es-AR')}`
    : null
  return baseTemplate(`
    ${icon('⚠️', '#FEF3C7')}
    ${h1('No pudimos confirmar una reserva por tope de pacientes')}
    ${para(`<strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong> pagó una sesión para el ${params.fecha} a las ${params.hora} hs${montoFmt ? ` (${montoFmt})` : ''}, pero no pudimos confirmar el turno porque alcanzaste el límite de pacientes activos de tu plan.`)}
    ${infoBox('El pago quedó registrado. Para resolverlo, pasá a un plan pago (podés hacerlo ahora mismo y confirmar el turno) o archivá un paciente para liberar un lugar. Si preferís, también podés devolver el pago y coordinar directamente con el paciente.', '#FFFBEB', '#F59E0B', '#92400E')}
    ${cta('Ver planes &rarr;', 'https://app.klia.com.ar/planes')}
    ${help(`Dudas: <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>`)}
  `, 'Límite de pacientes alcanzado — Klia')
}

export function emailPagoSesionRechazada(params: {
  destinatario: 'paciente' | 'profesional'
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail?: string | null
  fecha: string
  hora: string
}): string {
  const esPaciente = params.destinatario === 'paciente'
  return baseTemplate(`
    ${icon('❌', '#FEE2E2')}
    ${h1(esPaciente ? 'No pudimos procesar tu pago' : 'Sesión no confirmada por falta de pago')}
    ${esPaciente
      ? para(`Hola <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, luego de varios intentos no pudimos procesar tu pago. Tu sesión del ${params.fecha} a las ${params.hora} hs fue <strong style="color:#dc2626;">cancelada</strong>.`)
      : para(`La sesión del <strong style="color:#2b2f38;font-weight:600;">${params.fecha} a las ${params.hora} hs</strong> con <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong> fue cancelada por falta de pago luego de 3 intentos fallidos.`)
    }
    ${infoBox(
      esPaciente
        ? 'Si querés agendar una nueva sesión, contactá directamente a tu profesional.'
        : `El turno fue liberado en tu agenda. Podés contactar al paciente si lo considerás necesario.`,
      '#FEF2F2', '#EF4444', '#991B1B'
    )}
    ${esPaciente
      ? help('¿Dudas o cambios? Respondé este correo.')
      : help(`Dudas: <a href="mailto:hola@klia.com.ar" style="color:#2563EB;text-decoration:none;font-weight:600;">hola@klia.com.ar</a>`)
    }
  `, 'Sesión cancelada — Klia', (esPaciente && params.profesionalEmail) ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailPagoSesionVencida(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail: string | null
  fecha: string
}): string {
  return baseTemplate(`
    ${icon('⏰', '#FEF3C7')}
    ${h1('Tu reserva venció')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, el tiempo para completar el pago de tu sesión del ${params.fecha} con <strong style="color:#2b2f38;font-weight:600;">${params.profesionalNombre}</strong> expiró.`)}
    ${infoBox('Tu lugar fue liberado. Si querés agendar una nueva sesión, contactá directamente a tu profesional.', '#FFFBEB', '#F59E0B', '#92400E')}
    ${help('¿Dudas o cambios? Respondé este correo.')}
  `, 'Tu reserva venció — Klia', params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailTurnoTransferenciaVencido(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail: string | null
  fecha: string
  bookingSlug: string | null
}): string {
  const reservarUrl = params.bookingSlug ? construirLinkReservaPublica(params.bookingSlug) : null
  return baseTemplate(`
    ${icon('⏰', '#FEF3C7')}
    ${h1('Tu reserva venció')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, no recibimos el comprobante de tu transferencia a tiempo para tu sesión del ${params.fecha} con <strong style="color:#2b2f38;font-weight:600;">${params.profesionalNombre}</strong>.`)}
    ${infoBox('Tu horario fue liberado. Si todavía querés agendar, podés volver a reservar cuando quieras.', '#FFFBEB', '#F59E0B', '#92400E')}
    ${reservarUrl ? cta('Reservar de nuevo &rarr;', reservarUrl) : ''}
    ${help('¿Dudas o cambios? Respondé este correo.')}
  `, 'Tu reserva venció — Klia', params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailRecuperacionContrasena(nombre: string, resetUrl: string): string {
  return baseTemplate(`
    ${icon('🔐', '#EFF6FF')}
    ${h1('Recuperá tu contraseña')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta en Klia. Hacé click en el botón para crear una nueva.`)}
    ${cta('Crear nueva contraseña', resetUrl)}
    <hr style="border:none;border-top:1px solid #e0e3e5;margin:32px 0;" />
    <p style="margin:0;font-size:12px;color:#747782;text-align:center;">
      Si no solicitaste este cambio podés ignorar este email. Tu contraseña no será modificada.
    </p>
    <p style="margin:8px 0 0;font-size:12px;color:#747782;text-align:center;">
      Este link expira en 24 horas.
    </p>
  `, 'Recuperá tu contraseña en Klia')
}

// ── Booking public flow ───────────────────────────────────────────────────────

export function emailBookingConfirmacion(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail: string | null
  especialidad: string
  tipo: string        // 'Sesión' | 'Entrevista inicial'
  fecha: string       // formatted, e.g. "martes 27 de mayo de 2026"
  hora: string        // 'HH:MM'
  duracion: number    // minutes
  modalidad: string   // 'presencial' | 'videollamada' | 'telefonica'
  medioPago: 'mercadopago' | 'transferencia' | 'sin_pago'
  monto?: number
  moneda?: string
  referencia?: string  // short hash
  meetLink?: string | null
  tipoPropio?: boolean  // true si params.tipo es el nombre de un tipo de turno propio (no "Sesión"/"Entrevista inicial")
  gcalUrl?: string | null  // URL "Agregar a Google Calendar" — armada en finalizar-reserva.ts (buildGCalUrl)
}): string {
  const modalidadLabel: Record<string, string> = {
    presencial: 'Presencial',
    videollamada: 'Videollamada',
    telefonica: 'Telefónica',
  }
  const modalidadFmt = modalidadLabel[params.modalidad] ?? params.modalidad
  const firstName = params.pacienteNombre.split(' ')[0]

  // El copy de esta primera línea depende del medio de pago — con transferencia el
  // pago todavía no está verificado (queda a confirmación manual del profesional en
  // Agenda), y sin_pago directamente no hay monto involucrado. Decir "pago procesado"
  // en esos dos casos sería falso, no una simplificación aceptable.
  //
  // Con un tipo propio, params.tipo es un nombre libre que el profesional eligió
  // ("Evaluación Psicodiagnóstica", "Consulta VIP") — minuscularlo con
  // toLowerCase() o forzarlo dentro de "tu ___ fue agendada" (concordancia de
  // "sesión"/"entrevista") rompería mayúsculas intencionales o quedaría raro
  // gramaticalmente. Por eso el copy cambia de forma, no solo de texto.
  const introTexto: Record<typeof params.medioPago, string> = params.tipoPropio ? {
    mercadopago: `tu reserva de «${params.tipo}» fue agendada y el pago procesado correctamente.`,
    transferencia: `tu reserva de «${params.tipo}» fue agendada. Recordá enviar el comprobante de tu transferencia para confirmar el pago.`,
    sin_pago: `tu reserva de «${params.tipo}» fue agendada.`,
  } : {
    mercadopago: `tu ${params.tipo.toLowerCase()} fue agendada y el pago procesado correctamente.`,
    transferencia: `tu ${params.tipo.toLowerCase()} fue agendada. Recordá enviar el comprobante de tu transferencia para confirmar el pago.`,
    sin_pago: `tu ${params.tipo.toLowerCase()} fue agendada.`,
  }

  const tienePago = params.monto != null && params.moneda != null
  const sym = params.moneda === 'USD' ? 'US$' : params.moneda === 'EUR' ? '€' : '$'
  const montoFmt = tienePago ? `${sym}${params.monto!.toLocaleString('es-AR')} ${params.moneda}` : null
  const montoLabel = params.medioPago === 'transferencia' ? 'Monto a transferir' : 'Total abonado'

  return baseTemplate(`
    ${icon('✅', '#DCFCE7')}
    ${h1('¡Reserva confirmada!')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${firstName}</strong>, ${introTexto[params.medioPago]}`)}

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"
      style="background-color:#F6F7F9;border-radius:12px;border:1px solid #E7E9EE;margin-top:24px;">
      <tr><td style="padding:18px 20px;">
        <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#8A93A1;text-transform:uppercase;letter-spacing:0.08em;">
          Detalle de tu reserva
        </p>
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;width:40%;">Profesional</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">
              ${params.profesionalNombre}${params.especialidad ? `<br><span style="font-weight:400;color:#5B6472;font-size:12px;">${params.especialidad}</span>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Tipo</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">${params.tipo}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Fecha</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">${params.fecha.charAt(0).toUpperCase()}${params.fecha.slice(1)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Horario</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">${params.hora} hs · ${params.duracion} min</td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Modalidad</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">${modalidadFmt}</td>
          </tr>
          ${tienePago ? `<tr>
            <td style="padding:10px 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:#0B1220;">${montoLabel}</td>
            <td style="padding:10px 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:#047857;text-align:right;">${montoFmt}</td>
          </tr>` : ''}
        </table>
      </td></tr>
    </table>

    ${params.modalidad === 'videollamada' && params.meetLink ? `
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 0;">
      <tr>
        <td align="center" bgcolor="#1F4FD9" style="background-color:#1F4FD9;border-radius:12px;">
          <a href="${params.meetLink}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">🎥 Unirse a la videollamada</a>
        </td>
      </tr>
    </table>` : ''}

    ${params.gcalUrl ? `
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:24px auto 0;">
      <tr>
        <td align="center" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #1F4FD9;border-radius:12px;">
          <a href="${params.gcalUrl}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#1F4FD9;text-decoration:none;border-radius:12px;">📅 Agregar a Google Calendar</a>
        </td>
      </tr>
    </table>` : ''}

    ${params.referencia ? infoBox(`
      <p style="margin:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;color:#0f3a27;">Referencia de pago</p>
      <p style="margin:0;font-family:'Courier New',Courier,monospace;font-size:14px;font-weight:600;color:#1d4a36;letter-spacing:0.06em;">${params.referencia}</p>
      <p style="margin:6px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#2d6a4f;">Guardá este código como comprobante de tu reserva.</p>
    `, '#f0fdf4', '#10b981', '#1d4a36') : ''}

    ${help('¿Dudas o cambios? Respondé este correo.')}
  `, `¡Reserva confirmada! — ${params.tipo} con ${params.profesionalNombre}`, params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailRecordatorioTurno({
  pacienteNombre,
  profesionalNombre,
  profesionalEspecialidad,
  profesionalEmail,
  fecha,
  hora,
  duracion,
  modalidad,
  meetLink,
  confirmarUrl,
  cancelarUrl,
}: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEspecialidad: string
  profesionalEmail: string | null
  fecha: string
  hora: string
  duracion: number
  modalidad: string
  meetLink?: string | null
  confirmarUrl: string
  cancelarUrl: string
}): string {
  const modalidadFmt = modalidad === 'videollamada' ? 'Videollamada' : modalidad === 'telefonica' ? 'Telefónica' : 'Presencial'
  return baseTemplate(`
    ${icon('🗓️', '#EFF6FF')}
    ${h1('Recordatorio de sesión')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${pacienteNombre}</strong>, te recordamos que mañana tenés una sesión agendada.`)}

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"
      style="background-color:#F6F7F9;border-radius:12px;border:1px solid #E7E9EE;margin-top:24px;">
      <tr><td style="padding:18px 20px;">
        <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#8A93A1;text-transform:uppercase;letter-spacing:0.08em;">
          Detalle de tu sesión
        </p>
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;width:40%;">Profesional</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">
              ${profesionalNombre}${profesionalEspecialidad ? `<br><span style="font-weight:400;color:#5B6472;font-size:12px;">${profesionalEspecialidad}</span>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Fecha</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;text-transform:capitalize;">${fecha}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Horario</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:600;color:#0B1220;text-align:right;">${hora}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Duración</td>
            <td style="padding:6px 0;border-bottom:1px solid #E7E9EE;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#0B1220;text-align:right;">${duracion} min</td>
          </tr>
          <tr>
            <td style="padding:6px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#8A93A1;">Modalidad</td>
            <td style="padding:6px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#0B1220;text-align:right;">${modalidadFmt}</td>
          </tr>
        </table>
      </td></tr>
    </table>

    ${meetLink ? `
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:28px auto 0;">
      <tr>
        <td align="center" bgcolor="#1F4FD9" style="background-color:#1F4FD9;border-radius:12px;">
          <a href="${meetLink}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">🎥 Unirse a la videollamada</a>
        </td>
      </tr>
    </table>` : ''}

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:28px auto 0;">
      <tr>
        <td align="center" bgcolor="#1F4FD9" style="background-color:#1F4FD9;border-radius:12px;">
          <a href="${confirmarUrl}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">✓ Confirmar turno</a>
        </td>
      </tr>
    </table>

    <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:12px auto 0;">
      <tr>
        <td align="center" style="border:1px solid #5B6472;border-radius:12px;">
          <a href="${cancelarUrl}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#5B6472;text-decoration:none;border-radius:12px;">Cancelar turno</a>
        </td>
      </tr>
    </table>

    ${help('Si cancelás, tu horario queda libre para que otro paciente lo pueda tomar.')}
  `, 'Recordatorio de sesión — Klia', profesionalEmail ? { nombre: profesionalNombre, email: profesionalEmail } : undefined)
}

export function emailTurnoCanceladoPorPaciente(params: {
  pacienteNombre: string
  pacienteApellido: string
  fecha: string
  hora: string
  pagado: boolean
  montoPagado?: number
  moneda?: string
  horasAnticipacion: number
  politicaHoras: number
  tardia: boolean
}): string {
  const nombreCompleto = `${params.pacienteNombre} ${params.pacienteApellido}`
  const montoFmt = params.montoPagado != null ? params.montoPagado.toLocaleString('es-AR') : null
  return baseTemplate(`
    ${icon('🚫', '#FEE2E2')}
    ${h1('Turno cancelado por el paciente')}
    ${para(`<strong style="color:#2b2f38;font-weight:600;">${nombreCompleto}</strong> canceló su turno del ${params.fecha} a las ${params.hora} hs.`)}
    ${params.pagado && montoFmt ? para(`El turno estaba abonado: <strong style="color:#2b2f38;font-weight:600;">${params.moneda} ${montoFmt}</strong>.`) : ''}
    ${para(`Canceló con <strong style="color:#2b2f38;font-weight:600;">${params.horasAnticipacion} hs</strong> de anticipación (tu política: devolución completa hasta <strong style="color:#2b2f38;font-weight:600;">${params.politicaHoras} hs</strong> antes) → <strong style="color:#2b2f38;font-weight:600;">${params.tardia ? 'fuera' : 'dentro'}</strong> de tu política.`)}
    ${params.pagado ? para('Resolvelo con el paciente.') : ''}
  `, `Turno cancelado por el paciente: ${nombreCompleto} — ${params.fecha} ${params.hora}`)
}

export function emailAutorizacionesPorVencer(
  nombre: string,
  pacientes: { nombre: string; fecha: string }[],
): string {
  const lista = pacientes
    .map((p) => `<li style="margin:0 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#444651;"><strong style="color:#2b2f38;">${p.nombre}</strong> — vence el ${p.fecha}</li>`)
    .join('')

  return baseTemplate(`
    ${icon('📋', '#fff4d1')}
    ${h1(pacientes.length === 1 ? 'Una autorización está por vencer' : 'Autorizaciones por vencer')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${nombre}</strong>, ${pacientes.length === 1 ? 'la siguiente autorización de obra social vence' : 'las siguientes autorizaciones de obra social vencen'} en 7 días:`)}
    <ul style="margin:20px 0 0;padding:0 0 0 20px;text-align:left;">${lista}</ul>
    ${infoBox('Revisá si hace falta gestionar la renovación con la obra social antes de la fecha de vencimiento.', '#fffbeb', '#d97706', '#92400e')}
    ${cta('Ver pacientes &rarr;', 'https://app.klia.com.ar/pacientes')}
  `, 'Autorizaciones de obra social por vencer — Klia')
}

export function emailPlanAlimentarioCompartido(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail: string | null
  planUrl: string
  mensajePersonalizado: string
}): string {
  return baseTemplate(`
    ${icon('🥗', '#EFF4FF')}
    ${h1('Tu plan alimentario')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, ${params.profesionalNombre} te comparte tu plan alimentario.`)}
    ${params.mensajePersonalizado ? infoBox(`💬 ${params.mensajePersonalizado}`, '#F0F4FF', '#2563EB', '#1E3A8A') : ''}
    ${cta('Ver mi plan alimentario', params.planUrl)}
    ${para('Lo podés abrir desde el celular cuando quieras, sin crear cuenta. Si tu profesional hace cambios, los vas a ver en el mismo link.')}
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:28px;border-top:1px solid #e8eaf0;">
      <tr><td style="padding:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#7a7f8a;text-align:center;">
        Si el botón no funciona, copiá y pegá este enlace:<br>
        <a href="${params.planUrl}" style="color:#2563EB;word-break:break-all;font-size:11px;">${params.planUrl}</a>
      </td></tr>
    </table>
  `, 'Tu plan alimentario', params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}

export function emailAntropometriaCompartido(params: {
  pacienteNombre: string
  profesionalNombre: string
  profesionalEmail: string | null
  informeUrl: string
  mensajePersonalizado: string
}): string {
  return baseTemplate(`
    ${icon('📏', '#EFF4FF')}
    ${h1('Tu evaluación antropométrica')}
    ${para(`Hola <strong style="color:#2b2f38;font-weight:600;">${params.pacienteNombre}</strong>, ${params.profesionalNombre} te comparte tu evaluación antropométrica.`)}
    ${params.mensajePersonalizado ? infoBox(`💬 ${params.mensajePersonalizado}`, '#F0F4FF', '#2563EB', '#1E3A8A') : ''}
    ${cta('Ver mi evaluación', params.informeUrl)}
    ${para('Lo podés abrir desde el celular cuando quieras, sin crear cuenta. Si tu profesional carga un nuevo control, vas a poder verlo en el mismo link.')}
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top:28px;border-top:1px solid #e8eaf0;">
      <tr><td style="padding:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#7a7f8a;text-align:center;">
        Si el botón no funciona, copiá y pegá este enlace:<br>
        <a href="${params.informeUrl}" style="color:#2563EB;word-break:break-all;font-size:11px;">${params.informeUrl}</a>
      </td></tr>
    </table>
  `, 'Tu evaluación antropométrica', params.profesionalEmail ? { nombre: params.profesionalNombre, email: params.profesionalEmail } : undefined)
}
