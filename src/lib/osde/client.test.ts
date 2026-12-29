// Corre con: npx tsx --test src/lib/osde/client.test.ts
// Mock de fetch global — nunca llama a OSDE real.
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { getAccessToken, osdeCancelar, osdePresentismo, _resetCacheTokenParaTests } from './client'

const ENV_KEYS = ['OSDE_BASE_URL', 'OSDE_CLIENT_ID', 'OSDE_CLIENT_SECRET', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const
let envOriginal: Record<string, string | undefined> = {}
let fetchOriginal: typeof fetch

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// getOsdeConfig() (llamada dentro de llamarOsde, para el header `provider`)
// pega contra Supabase vía el mismo fetch global — acá se la intercepta y se
// le devuelve "sin filas" (cae a los defaults de config.ts), nunca pega a
// una red real.
function esFetchASupabaseConfiguracion(url: string): boolean {
  return url.includes('fake-supabase.test') && url.includes('/rest/v1/configuracion')
}

beforeEach(() => {
  _resetCacheTokenParaTests()
  envOriginal = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  process.env.OSDE_BASE_URL = 'https://gateway.test-osde.com.ar'
  process.env.OSDE_CLIENT_ID = 'test-client-id'
  process.env.OSDE_CLIENT_SECRET = 'test-client-secret'
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake-supabase.test'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role-key'
  fetchOriginal = global.fetch
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (envOriginal[k] === undefined) delete process.env[k]
    else process.env[k] = envOriginal[k]
  }
  global.fetch = fetchOriginal
})

test('getAccessToken: pide un token nuevo y lo cachea (no vuelve a pedirlo dentro del TTL)', async () => {
  let llamadas = 0
  global.fetch = (async (_url: string, _init?: RequestInit) => {
    llamadas++
    return jsonResponse(200, { access_token: 'token-1', expires_in: 1600, token_type: 'Bearer' })
  }) as typeof fetch

  const t1 = await getAccessToken()
  const t2 = await getAccessToken()
  assert.equal(t1, 'token-1')
  assert.equal(t2, 'token-1')
  assert.equal(llamadas, 1) // la segunda vino de cache, no pegó a OSDE de nuevo
})

test('getAccessToken: login fallido (401 Invalid ApiKey) lanza con mensaje de diagnóstico, sin exponer credenciales', async () => {
  global.fetch = (async () => jsonResponse(401, { error: 'invalid_client', error_description: 'Invalid ApiKey' })) as typeof fetch
  await assert.rejects(() => getAccessToken(), (err: Error) => {
    assert.match(err.message, /^Login OSDE falló con status 401 \(host=gateway\.test-osde\.com\.ar, id_len=14, secret_len=18, espacios_en_env=false\)$/)
    // El client id/secret de prueba no deben aparecer en ninguna forma en el mensaje.
    assert.doesNotMatch(err.message, /test-client-id|test-client-secret/)
    return true
  })
})

test('getAccessToken: .trim() en las env vars — espacios de borde no rompen el login ni el header Authorization', async () => {
  process.env.OSDE_BASE_URL = '  https://gateway.test-osde.com.ar/  ' // con espacios y barra final
  process.env.OSDE_CLIENT_ID = ' test-client-id\n'
  process.env.OSDE_CLIENT_SECRET = '\ttest-client-secret '

  let urlRecibida = ''
  let authRecibido = ''
  global.fetch = (async (url: string, init?: RequestInit) => {
    urlRecibida = String(url)
    authRecibido = (init?.headers as Record<string, string>)?.Authorization ?? ''
    return jsonResponse(200, { access_token: 'token-1', expires_in: 1600, token_type: 'Bearer' })
  }) as typeof fetch

  const token = await getAccessToken()
  assert.equal(token, 'token-1')
  // Sin doble barra ("//os-oauthv2login") pese a que la env var terminaba en "/".
  assert.equal(urlRecibida, 'https://gateway.test-osde.com.ar/os-oauthv2login')
  // El Basic de Authorization usa los valores YA trimeados, no los crudos con espacios.
  assert.equal(authRecibido, `Basic ${Buffer.from('test-client-id:test-client-secret').toString('base64')}`)
})

test('getAccessToken: login fallido con espacios en alguna env var -> espacios_en_env=true en el mensaje', async () => {
  process.env.OSDE_CLIENT_ID = ' test-client-id' // con espacio al borde
  global.fetch = (async () => jsonResponse(401, { error: 'invalid_client' })) as typeof fetch
  await assert.rejects(() => getAccessToken(), (err: Error) => {
    assert.match(err.message, /espacios_en_env=true/)
    return true
  })
})

test('osdeCancelar: 401 "Access Token expired" dispara un reintento con token nuevo, y tiene éxito', async () => {
  let llamadasLogin = 0
  let llamadasCancelar = 0
  global.fetch = (async (url: string, init?: RequestInit) => {
    const urlStr = String(url)
    if (esFetchASupabaseConfiguracion(urlStr)) return jsonResponse(200, [])
    if (urlStr.includes('os-oauthv2login')) {
      llamadasLogin++
      return jsonResponse(200, { access_token: `token-${llamadasLogin}`, expires_in: 1600, token_type: 'Bearer' })
    }
    if (urlStr.includes('/cancelar/Appointment')) {
      llamadasCancelar++
      const auth = (init?.headers as Record<string, string>)?.Authorization
      if (llamadasCancelar === 1) {
        // El primer intento siempre usa el token ya cacheado (token-1) —
        // acá se simula que OSDE lo considera vencido.
        assert.equal(auth, 'Bearer token-1')
        return jsonResponse(401, { issue: [{ details: { text: 'keymanagement.service.access_token_expired: Access Token expired' } }] })
      }
      assert.equal(auth, 'Bearer token-2') // segundo intento: token renovado
      return jsonResponse(200, { ok: true })
    }
    throw new Error(`fetch inesperado a ${urlStr}`)
  }) as typeof fetch

  const resultado = await osdeCancelar('11111111-1111-1111-1111-111111111111', 'prov', { resourceType: 'Appointment' })
  assert.equal(resultado.ok, true)
  assert.equal(llamadasLogin, 2) // login inicial + la renovación forzada
  assert.equal(llamadasCancelar, 2) // el intento que falló + el reintento que tuvo éxito
})

test('osdePresentismo: un segundo 401 "expired" seguido no reintenta de nuevo (un solo reintento)', async () => {
  let llamadasPresentismo = 0
  global.fetch = (async (url: string) => {
    const urlStr = String(url)
    if (esFetchASupabaseConfiguracion(urlStr)) return jsonResponse(200, [])
    if (urlStr.includes('os-oauthv2login')) {
      return jsonResponse(200, { access_token: 'token-x', expires_in: 1600, token_type: 'Bearer' })
    }
    if (urlStr.includes('/presentismo/Appointment')) {
      llamadasPresentismo++
      return jsonResponse(401, { issue: [{ details: { text: 'Access Token expired' } }] })
    }
    throw new Error(`fetch inesperado a ${urlStr}`)
  }) as typeof fetch

  const resultado = await osdePresentismo('11111111-1111-1111-1111-111111111111', 'arrived', { resourceType: 'Appointment' })
  assert.equal(resultado.ok, false)
  if (!resultado.ok) {
    assert.equal(resultado.status, 401)
    assert.equal(resultado.reintentable, true) // no es un 400 de negocio
  }
  assert.equal(llamadasPresentismo, 2) // el original + el único reintento, nunca un tercero
})

test('osdeCancelar: 400 de negocio (OperationOutcome) no es reintentable', async () => {
  global.fetch = (async (url: string) => {
    const urlStr = String(url)
    if (esFetchASupabaseConfiguracion(urlStr)) return jsonResponse(200, [])
    if (urlStr.includes('os-oauthv2login')) {
      return jsonResponse(200, { access_token: 'token-x', expires_in: 1600, token_type: 'Bearer' })
    }
    return jsonResponse(400, {
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'error', code: 'invalid', details: { text: 'Error al cancelar el turno. El turno ya fue atendido.' } }],
    })
  }) as typeof fetch

  const resultado = await osdeCancelar('11111111-1111-1111-1111-111111111111', 'prov', { resourceType: 'Appointment' })
  assert.equal(resultado.ok, false)
  if (!resultado.ok) {
    assert.equal(resultado.status, 400)
    assert.equal(resultado.reintentable, false)
    assert.match(resultado.mensaje, /Error al cancelar el turno/)
  }
})

test('osdePresentismo: error de red (timeout) es reintentable', async () => {
  global.fetch = (async (url: string) => {
    const urlStr = String(url)
    if (esFetchASupabaseConfiguracion(urlStr)) return jsonResponse(200, [])
    if (urlStr.includes('os-oauthv2login')) {
      return jsonResponse(200, { access_token: 'token-x', expires_in: 1600, token_type: 'Bearer' })
    }
    throw new Error('network error simulado')
  }) as typeof fetch

  const resultado = await osdePresentismo('11111111-1111-1111-1111-111111111111', 'noshow', { resourceType: 'Appointment' })
  assert.equal(resultado.ok, false)
  if (!resultado.ok) assert.equal(resultado.reintentable, true)
})
