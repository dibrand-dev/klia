// Emails transaccionales de KLIA gestionados via Brevo.
// Los templates de Supabase (Confirm signup, Magic link, Reset password)
// deben estar vaciados en Authentication → Email Templates del dashboard.
import { BrevoClient } from '@getbrevo/brevo'

const client = new BrevoClient({
  apiKey: process.env.BREVO_API_KEY!,
})

export const REMITENTE = {
  name: 'KLIA',
  email: 'hola@klia.com.ar',
}

export async function enviarEmail({
  destinatario,
  nombreDestinatario,
  asunto,
  htmlContent,
  replyTo,
}: {
  destinatario: string
  nombreDestinatario: string
  asunto: string
  htmlContent: string
  replyTo?: { email: string; name?: string }
}): Promise<{ messageId: string | null }> {
  const result = await client.transactionalEmails.sendTransacEmail({
    sender: REMITENTE,
    to: [{ email: destinatario, name: nombreDestinatario }],
    subject: asunto,
    htmlContent,
    ...(replyTo ? { replyTo } : {}),
  })
  return { messageId: result.messageId ?? null }
}

// Mails dirigidos a un PACIENTE: el paciente ve el nombre de su profesional
// como remitente y, si responde, le llega al profesional — nunca a
// hola@klia.com.ar, que el paciente no tiene por qué conocer. Sin email del
// profesional (caso raro) se manda igual, sin replyTo, con un warning — un
// mail al paciente nunca se frena por esto.
export async function enviarEmailPaciente({
  destinatario,
  nombreDestinatario,
  asunto,
  htmlContent,
  profesional,
}: {
  destinatario: string
  nombreDestinatario: string
  asunto: string
  htmlContent: string
  profesional: { nombre: string; apellido: string; email: string | null }
}): Promise<{ messageId: string | null }> {
  const nombreCompleto = [profesional.nombre, profesional.apellido].filter(Boolean).join(' ') || 'Tu profesional'

  if (!profesional.email) {
    console.warn('[enviarEmailPaciente] profesional sin email — se envía sin replyTo', { destinatario })
  }

  const result = await client.transactionalEmails.sendTransacEmail({
    sender: { name: `${nombreCompleto} (vía KLIA)`, email: REMITENTE.email },
    to: [{ email: destinatario, name: nombreDestinatario }],
    subject: asunto,
    htmlContent,
    ...(profesional.email ? { replyTo: { email: profesional.email, name: nombreCompleto } } : {}),
  })
  return { messageId: result.messageId ?? null }
}
