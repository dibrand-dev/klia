// Verificación de resolverImagenTextoLibre() — PASO 2. No toca la base: usa
// un catálogo fijo (subconjunto real de vademecum_alimentos con
// image_status='ready', confirmado en producción el 2026-12-02) para poder
// correr offline y de forma reproducible.
// Uso: npx tsx scripts/test-resolver-imagen-texto-libre.ts
import { resolverImagenTextoLibre, extraerNombre, normalizar, type AlimentoConImagen } from '../src/lib/texto-libre-imagen'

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

type Caso = { texto: string; esperado: 'match' | 'null'; alimentoIdEsperado?: string }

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
]

let fallas = 0
for (const caso of CASOS) {
  const resultado = resolverImagenTextoLibre(caso.texto, CATALOGO)
  const ok = caso.esperado === 'null'
    ? resultado === null
    : resultado !== null && resultado.alimentoId === caso.alimentoIdEsperado
  if (!ok) fallas++
  console.log(
    `${ok ? '✓' : '✗ FALLA'} "${caso.texto}" → extraído: "${extraerNombre(caso.texto)}" (norm: "${normalizar(extraerNombre(caso.texto))}") → ${
      resultado ? `alimentoId=${resultado.alimentoId}` : 'null'
    }${ok ? '' : ` (esperaba ${caso.esperado === 'null' ? 'null' : `alimentoId=${caso.alimentoIdEsperado}`})`}`,
  )
}

console.log(`\n${CASOS.length - fallas}/${CASOS.length} casos OK`)
if (fallas > 0) process.exit(1)
