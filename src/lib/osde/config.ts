import { serviceClient } from '@/lib/supabase/service'

const DEFAULT_ACCESS_TTL_SEG = 1800
const DEFAULT_REFRESH_TTL_SEG = 604800
const DEFAULT_PROVIDER_CODIGO = 'KLIA'
const DEFAULT_VR_HABILITADO = false
const DEFAULT_DISPONIBILIDADES_MAX_ENTRIES = 50
const DEFAULT_DISPONIBILIDADES_MAX_DIAS = 120
const DEFAULT_SLOT_MAX_COUNT = 200
const DEFAULT_OUTBOX_MAX_INTENTOS = 5
const DEFAULT_NOSHOW_HORA_ART = 22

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
  // Límites de /api/osde/disponibilidades (Bundle batch): cuántos entries
  // acepta de una, y cuántos días de rango por entry. Ya existen como filas
  // reales en configuracion (osde_disponibilidades_max_entries/_max_dias);
  // los defaults de acá solo cubren el caso de que la fila se borre.
  disponibilidadesMaxEntries: number
  disponibilidadesMaxDias: number
  // Tope de _count de GET /fhir/Slot — ya existe como fila real en
  // configuracion (osde_slot_max_count=200); el default de acá solo cubre
  // el caso de que la fila se borre.
  slotMaxCount: number
  // Cola osde_outbox: intentos antes de pasar a 'error' definitivo, y hora
  // ART del job nocturno de noshow. NO confirmado en vivo que estas dos
  // filas ya existan en configuracion de klia-staging en este contenedor
  // (sin acceso de lectura a ese proyecto acá) — los defaults de acá cubren
  // ambos casos (fila ausente, o borrada).
  outboxMaxIntentos: number
  noshowHoraArt: number
}

// Sin cache entre requests — se lee de public.configuracion cada vez.
export async function getOsdeConfig(): Promise<OsdeConfig> {
  const supabase = serviceClient()
  const { data } = await supabase
    .from('configuracion')
    .select('clave, valor')
    .in('clave', [
      'osde_access_ttl_seg',
      'osde_refresh_ttl_seg',
      'osde_codigo_proveedor',
      'osde_vr_habilitado',
      'osde_disponibilidades_max_entries',
      'osde_disponibilidades_max_dias',
      'osde_slot_max_count',
      'osde_outbox_max_intentos',
      'osde_noshow_hora_art',
    ])

  const porClave = new Map((data ?? []).map((fila) => [fila.clave, fila.valor]))
  // Ojo: la clave real en `configuracion` es `osde_codigo_proveedor` (no
  // `osde_provider_codigo`, como decía antes acá) — bug que no se notaba
  // porque el valor real ('KLIA') coincide con el default.
  const providerCodigo = porClave.get('osde_codigo_proveedor')

  return {
    accessTtlSeg: parseEnteroPositivo(porClave.get('osde_access_ttl_seg'), DEFAULT_ACCESS_TTL_SEG),
    refreshTtlSeg: parseEnteroPositivo(porClave.get('osde_refresh_ttl_seg'), DEFAULT_REFRESH_TTL_SEG),
    providerCodigo: providerCodigo && providerCodigo.trim() ? providerCodigo : DEFAULT_PROVIDER_CODIGO,
    vrHabilitado: parseBooleano(porClave.get('osde_vr_habilitado'), DEFAULT_VR_HABILITADO),
    disponibilidadesMaxEntries: parseEnteroPositivo(porClave.get('osde_disponibilidades_max_entries'), DEFAULT_DISPONIBILIDADES_MAX_ENTRIES),
    disponibilidadesMaxDias: parseEnteroPositivo(porClave.get('osde_disponibilidades_max_dias'), DEFAULT_DISPONIBILIDADES_MAX_DIAS),
    slotMaxCount: parseEnteroPositivo(porClave.get('osde_slot_max_count'), DEFAULT_SLOT_MAX_COUNT),
    outboxMaxIntentos: parseEnteroPositivo(porClave.get('osde_outbox_max_intentos'), DEFAULT_OUTBOX_MAX_INTENTOS),
    noshowHoraArt: parseEnteroPositivo(porClave.get('osde_noshow_hora_art'), DEFAULT_NOSHOW_HORA_ART),
  }
}
