// Resuelve, por coincidencia de nombre, la imagen ya generada de un alimento
// del Vademécum (vademecum_alimentos.image_status='ready') para un ítem de
// texto libre de un plan alimentario modo simple (plan_comida_items.tipo=
// 'texto_libre', sin alimento_id). NUNCA genera imágenes nuevas, NUNCA
// adivina: si hay ambigüedad, devuelve null y el ítem se ve como hoy (sin
// miniatura). Ver CLAUDE.md — Imágenes de alimentos (Gemini).

import { serviceClient } from '@/lib/supabase/service'

export type AlimentoConImagen = {
  id: string
  fuente: string
  nombre: string
  imageUrl: string
}

export type ResultadoResolucion = {
  imageUrl: string
  alimentoId: string
}

// Catálogo ~65 filas hoy — se carga una vez por request con un cache en
// memoria de TTL corto (evita pegarle a Supabase en cada ítem de cada plan
// dentro de la misma corrida, sin arriesgar servir un catálogo muy viejo si
// se genera una imagen nueva en otro momento).
const CACHE_TTL_MS = 60_000
let cache: { data: AlimentoConImagen[]; expiresAt: number } | null = null

export async function obtenerCatalogoConImagen(
  db: ReturnType<typeof serviceClient> = serviceClient(),
): Promise<AlimentoConImagen[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.data

  const { data } = await db
    .from('vademecum_alimentos')
    .select('id, fuente, nombre, image_url')
    .eq('image_status', 'ready')
    .not('image_url', 'is', null)

  const catalogo: AlimentoConImagen[] = (data ?? [])
    .filter((a) => !!a.image_url)
    .map((a) => ({ id: String(a.id), fuente: a.fuente, nombre: a.nombre, imageUrl: a.image_url as string }))

  cache = { data: catalogo, expiresAt: Date.now() + CACHE_TTL_MS }
  return catalogo
}

// Solo para tests — evita que una corrida pise el cache de otra.
export function limpiarCacheCatalogo(): void {
  cache = null
}

const UNIDADES = 'unidad(?:es)?|gramos?|g|kg|ml|l|cucharadas?|tazas?|porciones?|porci[oó]n(?:es)?'

// "1 unidad de Tomate fresco (Uni.: 1 unidad mediana)" -> "Tomate fresco"
// "100 gramos de Espinaca" -> "Espinaca"
// Sin el patrón de cantidad (texto libre de instrucciones, etc.) se devuelve
// tal cual, recortado — la regla (a) de igualdad exacta decide si cruza.
export function extraerNombre(texto: string): string {
  let s = texto.trim()
  s = s.replace(/\(\s*Uni\.?\s*:[^)]*\)\s*$/i, '').trim()
  s = s.replace(new RegExp(`^\\d+(?:[.,]\\d+)?\\s*(?:${UNIDADES})\\s+de\\s+`, 'i'), '')
  return s.trim()
}

// minúsculas, sin tildes, sin puntuación, espacios colapsados, singular
// simple por palabra (plural → singular, "tomates" → "tomate").
function singularizarPalabra(p: string): string {
  if (p.length <= 3) return p
  if (/[aeiou]s$/.test(p)) return p.slice(0, -1)
  if (/[^aeiou]es$/.test(p)) return p.slice(0, -2)
  return p
}

export function normalizar(texto: string): string {
  const sinTildes = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
  const sinPuntuacion = sinTildes.replace(/[^a-z0-9\s]/g, ' ')
  const palabras = sinPuntuacion.split(/\s+/).filter(Boolean).map(singularizarPalabra)
  return palabras.join(' ')
}

function contieneCrudoOFresco(nombreNormalizado: string): boolean {
  return /\b(crud[oa]|fresc[oa])\b/.test(nombreNormalizado)
}

// Reglas en orden — ver PASO 2 del prompt para el detalle de cada una.
// Nunca elige al azar: ambigüedad en cualquier paso = null.
export function resolverImagenTextoLibre(
  texto: string,
  catalogo: AlimentoConImagen[],
): ResultadoResolucion | null {
  const nombreExtraido = extraerNombre(texto)
  const normTexto = normalizar(nombreExtraido)
  if (!normTexto) return null

  // (a) Igualdad exacta del nombre normalizado completo — ARGENFOOD u OFF.
  const exactos = catalogo.filter((a) => normalizar(a.nombre) === normTexto)
  if (exactos.length === 1) return { imageUrl: exactos[0].imageUrl, alimentoId: exactos[0].id }
  if (exactos.length > 1) return null // nombres duplicados en el catálogo — nunca al azar

  // (b) Solo ARGENFOOD: primer segmento (antes de la primera coma) igual a
  // la primera palabra del texto, y el resto de las palabras del texto
  // contenidas en el resto del nombre del alimento.
  const tokens = normTexto.split(' ').filter(Boolean)
  const primera = tokens[0]
  const restantes = tokens.slice(1)

  const candidatosB = catalogo.filter((a) => {
    if (a.fuente !== 'argenfood') return false
    const segmentos = a.nombre.split(',').map((s) => normalizar(s.trim()))
    if (segmentos[0] !== primera) return false
    const resto = segmentos.slice(1).join(' ')
    return restantes.every((t) => resto.includes(t))
  })

  if (candidatosB.length === 1) {
    return { imageUrl: candidatosB[0].imageUrl, alimentoId: candidatosB[0].id }
  }
  if (candidatosB.length > 1) {
    // (c) Empate entre variantes del mismo alimento base — preferir
    // crudo/a o fresco/a; si sigue habiendo empate o ambigüedad, null.
    const preferidos = candidatosB.filter((a) => contieneCrudoOFresco(normalizar(a.nombre)))
    if (preferidos.length === 1) return { imageUrl: preferidos[0].imageUrl, alimentoId: preferidos[0].id }
    return null
  }

  // (d) OFF (productos de marca) nunca llega hasta acá por aproximación —
  // la regla (b) ya lo excluye por fuente. Sin match → null.
  return null
}
