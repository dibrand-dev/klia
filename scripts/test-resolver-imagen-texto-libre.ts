// Verificación de resolverImagenTextoLibre() — PASO 2 (vademécum) y su
// extensión de imágenes genéricas por alias (PASO 2 del prompt de alias).
// No toca la base: usa catálogos fijos (subconjunto real de
// vademecum_alimentos con image_status='ready', confirmado en producción el
// 2026-12-02, + un catálogo de alias ficticio) para poder correr offline y
// de forma reproducible.
// Uso: npx tsx scripts/test-resolver-imagen-texto-libre.ts
import { resolverImagenTextoLibre, obtenerAliasConImagen, limpiarCacheCatalogo, extraerNombre, normalizar, type AlimentoConImagen, type AliasConImagen } from '../src/lib/texto-libre-imagen'

const CATALOGO: AlimentoConImagen[] = [
  { id: '110', fuente: 'argenfood', nombre: 'Tomate, fresco, crudo', imageUrl: 'https://img/tomate.webp' },
  { id: '75', fuente: 'argenfood', nombre: 'Espinaca, hoja, fresca, cruda', imageUrl: 'https://img/espinaca.webp' },
  { id: '114', fuente: 'argenfood', nombre: 'Zanahoria, raiz, pelada, fresca', imageUrl: 'https://img/zanahoria.webp' },
  { id: '87', fuente: 'argenfood', nombre: 'Papa, pulpa sin cáscara, fresca, cruda', imageUrl: 'https://img/papa.webp' },
  { id: '272', fuente: 'argenfood', nombre: 'Pechuga sin piel', imageUrl: 'https://img/pechuga.webp' },
  { id: '223', fuente: 'argenfood', nombre: 'Pollo, asado al horno', imageUrl: 'https://img/pollo-horno.webp' },
  { id: '224', fuente: 'argenfood', nombre: 'Pollo, asado a la parrilla', imageUrl: 'https://img/pollo-parrilla.webp' },
  { id: '138', fuente: 'argenfood', nombre: 'Manzana, pulpa, fresca, cruda', imageUrl: 'https://img/manzana-cruda.webp' },
  { id: '139', fuente: 'argenfood', nombre: 'Manzana, hervida', imageUrl: 'https://img/manzana-hervida.webp' },
  { id: '7798342711441', fuente: 'off', nombre: 'Atun', imageUrl: 'https://img/atun.webp' },
  { id: '7799120005998', fuente: 'off', nombre: 'Atun Al natural — aliada', imageUrl: 'https://img/atun-natural.webp' },
]

// Catálogo de alias ficticio — no son los reales de klia-staging, solo para
// ejercitar exacto/prefijo/tie-break/prioridad-sobre-vademécum offline.
const ALIAS: AliasConImagen[] = [
  { clave: 'arroz_integral', patron: 'arroz gallo integral', tipo: 'exacto', imageUrl: 'https://img/generic/arroz.webp' },
  { clave: 'tomate_generico', patron: 'tomate fresco', tipo: 'exacto', imageUrl: 'https://img/generic/tomate.webp' },
  { clave: 'pollo', patron: 'pollo', tipo: 'prefijo', imageUrl: 'https://img/generic/pollo.webp' },
  { clave: 'pollo_entero', patron: 'pollo entero', tipo: 'prefijo', imageUrl: 'https://img/generic/pollo-entero.webp' },
  { clave: 'nuez_a', patron: 'nuez', tipo: 'prefijo', imageUrl: 'https://img/generic/nuez-a.webp' },
  { clave: 'nuez_b', patron: 'nuez', tipo: 'prefijo', imageUrl: 'https://img/generic/nuez-b.webp' },
]

type Caso = { texto: string; esperado: 'match' | 'null'; alimentoIdEsperado?: string; aliasCatalogo?: AliasConImagen[] }

const CASOS: Caso[] = [
  { texto: '1 unidad de Tomate fresco (Uni.: 1 unidad mediana)', esperado: 'match', alimentoIdEsperado: '110' },
  { texto: '100 gramos de Espinaca', esperado: 'match', alimentoIdEsperado: '75' },
  { texto: '1 unidad de Zanahoria (Uni.: 1 unidad mediana)', esperado: 'match', alimentoIdEsperado: '114' },
  { texto: '1 unidad de Papa (Uni.: 1 unidad mediana)', esperado: 'match', alimentoIdEsperado: '87' },
  { texto: '1 unidad de Omelette de jamón, tomate y muzzarella (Uni.: 1 Porción/es)', esperado: 'null' },
  { texto: '1 unidad de Desayuno (Uni.: 1 Porción/es)', esperado: 'null' },
  { texto: 'Atún La Campagnola al natural', esperado: 'null' },
  // Casos adicionales, no pedidos explícitamente pero cubren las reglas (b)/(c)/(d):
  { texto: '1 unidad de Pollo sin piel (Uni.: 1/4 pata y muslo)', esperado: 'null' }, // "sin piel" no está en ninguno de los dos "Pollo, asado..."
  { texto: '1 unidad de Pollo (Uni.: 1 Porción/es)', esperado: 'null' }, // ambiguo entre horno/parrilla, ninguno tiene crudo/fresco → null
  { texto: '1 unidad de Manzana (Uni.: 1 unidad mediana)', esperado: 'match', alimentoIdEsperado: '138' }, // empate Manzana hervida/cruda, gana "cruda"
  { texto: 'Atun', esperado: 'match', alimentoIdEsperado: '7798342711441' }, // OFF, exacto
  { texto: 'Atun al natural', esperado: 'null' }, // OFF, no exacto ("Atun Al natural — aliada" != "Atun al natural") — nunca por aproximación
  // Alias por nombre genérico (prompt de "imágenes genéricas por nombre"):
  {
    texto: 'Arroz Gallo integral',
    esperado: 'match',
    alimentoIdEsperado: 'generico:arroz_integral',
    aliasCatalogo: ALIAS,
  }, // alias 'exacto'
  {
    texto: '1 unidad de Pollo relleno (Uni.: 1 Porción/es)',
    esperado: 'match',
    alimentoIdEsperado: 'generico:pollo',
    aliasCatalogo: ALIAS,
  }, // alias 'prefijo' simple, en límite de palabra ("pollo " seguido de más texto)
  {
    texto: 'Pollo entero al horno',
    esperado: 'match',
    alimentoIdEsperado: 'generico:pollo_entero',
    aliasCatalogo: ALIAS,
  }, // dos prefijos matchean ('pollo' y 'pollo entero') — gana el patrón más largo
  {
    texto: 'Polloentero sin espacio',
    esperado: 'null',
    aliasCatalogo: ALIAS,
  }, // "polloentero..." no tiene el espacio/límite de palabra después de "pollo" ni coincide con "pollo entero" — no debe matchear por una coincidencia parcial de substring
  {
    texto: 'Nuez',
    esperado: 'null',
    aliasCatalogo: ALIAS,
  }, // dos alias con el mismo patrón pero distinta clave — ambigüedad real, nunca al azar
  {
    texto: '1 unidad de Tomate fresco (Uni.: 1 unidad mediana)',
    esperado: 'match',
    alimentoIdEsperado: 'generico:tomate_generico',
    aliasCatalogo: ALIAS,
  }, // el alias tiene prioridad sobre el cruce con vademécum (sin alias, este mismo texto da id=110)
  {
    texto: '1 unidad de Tomate fresco (Uni.: 1 unidad mediana)',
    esperado: 'match',
    alimentoIdEsperado: '110',
  }, // mismo texto, sin catálogo de alias — sigue yendo al vademécum como antes
]

let fallas = 0
for (const caso of CASOS) {
  const resultado = resolverImagenTextoLibre(caso.texto, CATALOGO, caso.aliasCatalogo ?? [])
  const ok = caso.esperado === 'null'
    ? resultado === null
    : resultado !== null && resultado.alimentoId === caso.alimentoIdEsperado
  if (!ok) fallas++
  console.log(
    `${ok ? '✓' : '✗ FALLA'} "${caso.texto}"${caso.aliasCatalogo ? ' [con alias]' : ''} → extraído: "${extraerNombre(caso.texto)}" (norm: "${normalizar(extraerNombre(caso.texto))}") → ${
      resultado ? `alimentoId=${resultado.alimentoId}` : 'null'
    }${ok ? '' : ` (esperaba ${caso.esperado === 'null' ? 'null' : `alimentoId=${caso.alimentoIdEsperado}`})`}`,
  )
}

console.log(`\n${CASOS.length - fallas}/${CASOS.length} casos OK`)

// Tolerancia a tablas inexistentes (producción, al momento de escribir esto,
// todavía no tiene alimento_imagenes_genericas/alias — PASO 2.4 del prompt
// de alias): simula el error real de PostgREST cuando la relación no
// existe y confirma que obtenerAliasConImagen() nunca lanza, devuelve []
// y no rompe nada río abajo.
function dbQueConFalla() {
  const error = { message: 'relation "public.alimento_imagenes_alias" does not exist', code: '42P01' }
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    not: () => chain,
    then: (resolve: (v: { data: null; error: typeof error }) => void) => resolve({ data: null, error }),
  }
  return { from: () => chain } as any
}

async function testTolerancia(): Promise<boolean> {
  limpiarCacheCatalogo()
  try {
    const alias = await obtenerAliasConImagen(dbQueConFalla())
    const ok = Array.isArray(alias) && alias.length === 0
    console.log(`${ok ? '✓' : '✗ FALLA'} obtenerAliasConImagen() con tablas inexistentes → [] sin lanzar`)
    return ok
  } catch (err) {
    console.log(`✗ FALLA obtenerAliasConImagen() lanzó en vez de degradar: ${err}`)
    return false
  }
}

testTolerancia().then((ok) => {
  if (fallas > 0 || !ok) process.exit(1)
})
