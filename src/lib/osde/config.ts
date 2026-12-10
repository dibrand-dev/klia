import { serviceClient } from '@/lib/supabase/service'

const DEFAULT_ACCESS_TTL_SEG = 1800
const DEFAULT_REFRESH_TTL_SEG = 604800

function parseEnteroPositivo(valor: string | null | undefined, fallback: number): number {
  if (!valor) return fallback
  const n = Number(valor)
  if (!Number.isInteger(n) || n <= 0) return fallback
  return n
}

export type OsdeConfig = { accessTtlSeg: number; refreshTtlSeg: number }

// Sin cache entre requests — se lee de public.configuracion cada vez.
export async function getOsdeConfig(): Promise<OsdeConfig> {
  const supabase = serviceClient()
  const { data } = await supabase
    .from('configuracion')
    .select('clave, valor')
    .in('clave', ['osde_access_ttl_seg', 'osde_refresh_ttl_seg'])

  const porClave = new Map((data ?? []).map((fila) => [fila.clave, fila.valor]))

  return {
    accessTtlSeg: parseEnteroPositivo(porClave.get('osde_access_ttl_seg'), DEFAULT_ACCESS_TTL_SEG),
    refreshTtlSeg: parseEnteroPositivo(porClave.get('osde_refresh_ttl_seg'), DEFAULT_REFRESH_TTL_SEG),
  }
}
