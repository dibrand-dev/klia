import 'server-only'
import { serviceClient } from '@/lib/supabase/service'

// Credenciales de Mercado Pago de cada profesional. La tabla tiene RLS sin
// políticas: solo se accede con service_role. Los tokens no salen del servidor.

export interface CredencialesMp {
  accessToken: string
  refreshToken: string | null
  tokenExpiry: string | null
}

const TABLA = 'profesional_mp_credenciales'

/** Cookie con el state de OAuth del navegador que inició la conexión. */
export const COOKIE_ESTADO_MP = 'mp_oauth_state'

// Solo código y mensaje: el detalle del error puede traer la fila, con el token.
function fallar(accion: string, terapeutaId: string, error: { code?: string; message: string }): never {
  console.error(`[mp-credenciales] error al ${accion}`, terapeutaId, error.code, error.message)
  throw new Error(`Error al ${accion} las credenciales de Mercado Pago`)
}

/** null es "no conectó Mercado Pago". Si la lectura falla tira error: no es lo mismo. */
export async function leerCredencialesMp(terapeutaId: string): Promise<CredencialesMp | null> {
  const { data, error } = await serviceClient()
    .from(TABLA)
    .select('access_token, refresh_token, token_expiry')
    .eq('terapeuta_id', terapeutaId)
    .maybeSingle()
  if (error) fallar('leer', terapeutaId, error)
  if (!data) return null
  return { accessToken: data.access_token, refreshToken: data.refresh_token, tokenExpiry: data.token_expiry }
}

export async function guardarCredencialesMp(terapeutaId: string, credenciales: CredencialesMp): Promise<void> {
  const { error } = await serviceClient().from(TABLA).upsert({
    terapeuta_id: terapeutaId,
    access_token: credenciales.accessToken,
    refresh_token: credenciales.refreshToken,
    token_expiry: credenciales.tokenExpiry,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'terapeuta_id' })
  if (error) fallar('guardar', terapeutaId, error)
}

export async function borrarCredencialesMp(terapeutaId: string): Promise<void> {
  const { error } = await serviceClient().from(TABLA).delete().eq('terapeuta_id', terapeutaId)
  if (error) fallar('borrar', terapeutaId, error)
}
