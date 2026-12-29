// Cliente Klia→OSDE (saliente): login OAuth client_credentials + las dos
// llamadas de negocio (cancelar, presentismo). Nunca loguea tokens, secret,
// CUIT, DNI ni datos de Patient — solo status HTTP y mensajes de
// OperationOutcome, que son genéricos por diseño del lado de OSDE.

import { getOsdeConfig } from '@/lib/osde/config'

const TIMEOUT_MS = 10_000

function getEnvVar(nombre: 'OSDE_BASE_URL' | 'OSDE_CLIENT_ID' | 'OSDE_CLIENT_SECRET'): string {
  const valor = process.env[nombre]
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`)
  return valor
}

type CacheToken = { accessToken: string; expiraEn: number } | null
let cacheToken: CacheToken = null

// Solo para tests — nunca se llama desde código de producción.
export function _resetCacheTokenParaTests(): void {
  cacheToken = null
}

async function fetchConTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeoutId)
  }
}

type RespuestaLogin = { access_token: string; expires_in: number; token_type: string; email?: string }

// Detecta espacios/saltos de línea al borde en el valor CRUDO de la env var
// (antes de trim) — típico de un copy-paste a Vercel. Nunca se usa el valor
// en sí, solo este booleano, para el diagnóstico del 401.
function tieneEspaciosAlBorde(valorCrudo: string): boolean {
  return valorCrudo !== valorCrudo.trim()
}

async function solicitarNuevoToken(): Promise<{ accessToken: string; expiresIn: number }> {
  const baseUrlCruda = getEnvVar('OSDE_BASE_URL')
  const clientIdCrudo = getEnvVar('OSDE_CLIENT_ID')
  const clientSecretCrudo = getEnvVar('OSDE_CLIENT_SECRET')
  const espaciosEnEnv = [baseUrlCruda, clientIdCrudo, clientSecretCrudo].some(tieneEspaciosAlBorde)

  // .trim() en las tres — y a la base URL además se le sacan las barras
  // finales, para que no quede un "//os-oauthv2login" si la env var en
  // Vercel termina en "/".
  const baseUrl = baseUrlCruda.trim().replace(/\/+$/, '')
  const clientId = clientIdCrudo.trim()
  const clientSecret = clientSecretCrudo.trim()
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')

  let res: Response
  try {
    res = await fetchConTimeout(`${baseUrl}/os-oauthv2login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: '*/*',
        grant_type: 'client_credentials',
        Authorization: `Basic ${basic}`,
      },
    })
  } catch {
    throw new Error('Error de red haciendo login contra OSDE')
  }

  if (!res.ok) {
    // Nunca loguear el body de la respuesta de login (podría traer datos de
    // la cuenta OSDE), ni el client id/secret ni nada derivado de ellos
    // (prefijo, hash) — solo status, host, largos y si había espacios de
    // borde, para poder diagnosticar un 401 "las credenciales andan por
    // curl pero no desde acá" sin exponer nada sensible.
    let host = 'desconocido'
    try {
      host = new URL(baseUrl).hostname
    } catch {
      // baseUrl mal formada — host queda en 'desconocido', no hace falta más.
    }
    throw new Error(
      `Login OSDE falló con status ${res.status} (host=${host}, id_len=${clientId.length}, secret_len=${clientSecret.length}, espacios_en_env=${espaciosEnEnv})`,
    )
  }

  const data = (await res.json().catch(() => null)) as RespuestaLogin | null
  if (!data?.access_token || !data.expires_in) {
    throw new Error('Login OSDE devolvió una respuesta sin access_token')
  }

  return { accessToken: data.access_token, expiresIn: data.expires_in }
}

// Cache en memoria — vive mientras viva la instancia serverless. Expiración
// con 60s de margen para no usar un token a punto de vencer.
export async function getAccessToken(forzarRenovacion = false): Promise<string> {
  const ahora = Date.now()
  if (!forzarRenovacion && cacheToken && cacheToken.expiraEn > ahora) {
    return cacheToken.accessToken
  }
  const { accessToken, expiresIn } = await solicitarNuevoToken()
  cacheToken = { accessToken, expiraEn: ahora + Math.max(expiresIn - 60, 0) * 1000 }
  return accessToken
}

export type ResultadoLlamadaOsde =
  | { ok: true; body: unknown }
  | { ok: false; status: number; mensaje: string; reintentable: boolean }

function esTokenExpirado(status: number, body: unknown): boolean {
  if (status !== 401) return false
  const texto = JSON.stringify(body ?? '')
  return texto.includes('access_token_expired') || texto.includes('Access Token expired')
}

// OperationOutcome de OSDE: {issue:[{code:'invalid', details:{text:'Error al
// cancelar el turno. <descripción>'}}]} — nunca se loguea el texto completo
// (puede traer datos del paciente si OSDE los incluye en la descripción),
// solo se propaga como mensaje de error interno.
function extraerMensajeOperationOutcome(body: unknown): string | null {
  const b = body as { issue?: Array<{ details?: { text?: string } }> } | null
  const texto = b?.issue?.[0]?.details?.text
  return typeof texto === 'string' ? texto : null
}

async function llamarOsde(path: string, metodo: string, body: Record<string, unknown>): Promise<ResultadoLlamadaOsde> {
  const baseUrl = getEnvVar('OSDE_BASE_URL')
  const { providerCodigo } = await getOsdeConfig()

  let token = await getAccessToken()
  let yaReintento = false

  while (true) {
    let res: Response
    try {
      res = await fetchConTimeout(`${baseUrl}${path}`, {
        method: metodo,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          provider: providerCodigo,
        },
        body: JSON.stringify(body),
      })
    } catch {
      return { ok: false, status: 0, mensaje: 'Error de red llamando a OSDE', reintentable: true }
    }

    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      // Respuesta sin body (ej. 500 sin contenido) — no es un error de parseo real.
    }

    if (res.ok) return { ok: true, body: data }

    if (!yaReintento && esTokenExpirado(res.status, data)) {
      yaReintento = true
      token = await getAccessToken(true)
      continue
    }

    // 400 = error de negocio de OSDE (OperationOutcome code 'invalid') — no
    // se reintenta. Cualquier otro status (401 persistente, 5xx, etc.) se
    // trata como transitorio y se reintenta con backoff desde afuera.
    return {
      ok: false,
      status: res.status,
      mensaje: extraerMensajeOperationOutcome(data) ?? `OSDE respondió ${res.status}`,
      reintentable: res.status !== 400,
    }
  }
}

export async function osdeCancelar(osdeUuid: string, motivo: string, appointmentBody: Record<string, unknown>): Promise<ResultadoLlamadaOsde> {
  void motivo // ya está horneado dentro de appointmentBody (cancelationReason) — se deja el parámetro para que el llamador documente intención.
  return llamarOsde(`/os-providerturnosinterop/externo/cancelar/Appointment?identifier=${encodeURIComponent(osdeUuid)}`, 'PUT', appointmentBody)
}

export async function osdePresentismo(
  osdeUuid: string,
  status: 'arrived' | 'noshow',
  appointmentBody: Record<string, unknown>,
): Promise<ResultadoLlamadaOsde> {
  void status // idem — ya está horneado dentro de appointmentBody (Appointment.status).
  return llamarOsde(`/os-providerturnosinterop/externo/presentismo/Appointment?identifier=${encodeURIComponent(osdeUuid)}`, 'PUT', appointmentBody)
}
