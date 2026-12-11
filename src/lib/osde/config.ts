import { serviceClient } from '@/lib/supabase/service'

const DEFAULT_ACCESS_TTL_SEG = 1800
const DEFAULT_REFRESH_TTL_SEG = 604800
const DEFAULT_PROVIDER_CODIGO = 'KLIA'
const DEFAULT_VR_HABILITADO = false

function parseEnteroPositivo(valor: string | null | undefined, fallback: number): number {
  if (!valor) return fallback
  const n = Number(valor)
  if (!Number.isInteger(n) || n <= 0) return fallback
  return n
}

function parseBooleano(valor: string | null | undefined, fallback: boolean): boolean {
  if (valor === 'true') return true
  if (valor === 'false') return false
  return fallback
}

export type OsdeConfig = {
  accessTtlSeg: number
  refreshTtlSeg: number
  providerCodigo: string
  // VR (videollamada/online) fuera de alcance acordado con OSDE — en false
  // (default) no se publican ni se generan slots de sedes online. Fila en
  // configuracion la agrega un admin por SQL; sin fila, se trata como false.
  vrHabilitado: boolean
}

// Sin cache entre requests — se lee de public.configuracion cada vez.
export async function getOsdeConfig(): Promise<OsdeConfig> {
  const supabase = serviceClient()
  const { data } = await supabase
    .from('configuracion')
    .select('clave, valor')
    .in('clave', ['osde_access_ttl_seg', 'osde_refresh_ttl_seg', 'osde_provider_codigo', 'osde_vr_habilitado'])

  const porClave = new Map((data ?? []).map((fila) => [fila.clave, fila.valor]))
  const providerCodigo = porClave.get('osde_provider_codigo')

  return {
    accessTtlSeg: parseEnteroPositivo(porClave.get('osde_access_ttl_seg'), DEFAULT_ACCESS_TTL_SEG),
    refreshTtlSeg: parseEnteroPositivo(porClave.get('osde_refresh_ttl_seg'), DEFAULT_REFRESH_TTL_SEG),
    providerCodigo: providerCodigo && providerCodigo.trim() ? providerCodigo : DEFAULT_PROVIDER_CODIGO,
    vrHabilitado: parseBooleano(porClave.get('osde_vr_habilitado'), DEFAULT_VR_HABILITADO),
  }
}
