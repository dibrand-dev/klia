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

// Imágenes genéricas por nombre (alimento_imagenes_genericas +
// alimento_imagenes_alias) — para ítems de texto libre que no corresponden
// a un alimento puntual del vademécum (platos preparados, "pollo",
// "atún", etc.). Un alias resuelve a una clave con una sola imagen
// genérica compartida por todas las variantes que matchean ese patrón.
export type AliasConImagen = {
  clave: string
  patron: string
  tipo: 'exacto' | 'prefijo'
  imageUrl: string
}

let cacheAlias: { data: AliasConImagen[]; expiresAt: number } | null = null
let aliasErrorLogueado = false

// Tolerante a que las tablas todavía no existan (producción, al momento de
// escribir esto, todavía no las tiene — se crean primero en staging). Si la
// consulta falla por lo que sea, se loguea una sola vez por instancia del
// server y se sigue como si no hubiera alias — nunca rompe la resolución
// por vademécum.
export async function obtenerAliasConImagen(
  db: ReturnType<typeof serviceClient> = serviceClient(),
): Promise<AliasConImagen[]> {
  if (cacheAlias && cacheAlias.expiresAt > Date.now()) return cacheAlias.data

  try {
    const [{ data: genericas, error: errorGenericas }, { data: alias, error: errorAlias }] = await Promise.all([
      db
        .from('alimento_imagenes_genericas')
        .select('clave, image_url')
        .eq('image_status', 'ready')
        .not('image_url', 'is', null),
      db.from('alimento_imagenes_alias').select('patron, tipo, clave'),
    ])
    if (errorGenericas) throw errorGenericas
    if (errorAlias) throw errorAlias

    const imagenPorClave = new Map<string, string>()
    for (const g of genericas ?? []) {
      if (g.image_url) imagenPorClave.set(g.clave, g.image_url)
    }

    const catalogo: AliasConImagen[] = []
    for (const a of alias ?? []) {
      if (a.tipo !== 'exacto' && a.tipo !== 'prefijo') continue
      const imageUrl = imagenPorClave.get(a.clave)
      if (!imageUrl) continue // clave sin imagen lista todavía — no participa
      catalogo.push({ clave: a.clave, patron: a.patron, tipo: a.tipo, imageUrl })
    }

    cacheAlias = { data: catalogo, expiresAt: Date.now() + CACHE_TTL_MS }
    return catalogo
  } catch (err) {
    if (!aliasErrorLogueado) {
      console.error('[texto-libre-imagen] No se pudo cargar alimento_imagenes_alias/genericas (¿tablas no creadas todavía en este entorno?):', err)
      aliasErrorLogueado = true
    }
    cacheAlias = { data: [], expiresAt: Date.now() + CACHE_TTL_MS }
    return []
  }
}

// Solo para tests — evita que una corrida pise el cache de otra.
export function limpiarCacheCatalogo(): void {
  cache = null
  cacheAlias = null
  aliasErrorLogueado = false
}

const UNIDADES = 'unidad(?:es)?|gramos?|g|kg|ml|l|cucharadas?|cucharaditas?|tazas?|vasos?|porciones?|porci[oó]n(?:es)?|rodajas?|fetas?'

// Cantidad inicial: número con decimales (punto o coma), fracción simple
// ("1/2", "1/4") o en palabras (un/una/uno, dos, tres, medio/media, cuarto).
// Única fuente de verdad para la cantidad — no duplicar en otro lado.
const CANTIDAD = '\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|un[ao]?|dos|tres|medi[oa]|cuarto'

// "1 unidad de Tomate fresco (Uni.: 1 unidad mediana)" -> "Tomate fresco"
// "100 gramos de Espinaca" -> "Espinaca"
// "2 tostadas de pan integral" -> "tostadas de pan integral" — "tostada" no
// es una unidad reconocida (es el alimento), así que solo se quita la
// cantidad y queda "de" sin tocar; así cruza igual que "tostada de pan
// integral" sin cantidad (mismo texto normalizado una vez singularizado).
// "media taza de te" -> "te" (cantidad + unidad + "de", todo se quita).
// Sin el patrón de cantidad (texto libre de instrucciones, etc.) se devuelve
// tal cual, recortado — la regla (a) de igualdad exacta decide si cruza.
export function extraerNombre(texto: string): string {
  let s = texto.trim()
  s = s.replace(/\(\s*Uni\.?\s*:[^)]*\)\s*$/i, '').trim()
  s = s.replace(
    new RegExp(`^(?:${CANTIDAD})\\s*(?:(?:${UNIDADES})\\s+de\\s+|de\\s+)?`, 'i'),
    '',
  )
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

// Alias por nombre genérico — se prueba ANTES del cruce con el vademécum.
// 'exacto': igualdad del patrón normalizado contra el texto normalizado.
// 'prefijo': el texto empieza con el patrón en límite de palabra (el patrón
// solo o seguido de espacio o ':' — este último no ocurre en la práctica una
// vez normalizado, que ya convierte ':' en espacio, pero se deja explícito
// por si la normalización cambia). Nunca al azar: si hay empate entre claves
// distintas (incluso tras preferir el patrón más largo), null.
function resolverImagenPorAlias(normTexto: string, catalogoAlias: AliasConImagen[]): ResultadoResolucion | null {
  if (catalogoAlias.length === 0) return null

  const exactos = catalogoAlias.filter((a) => a.tipo === 'exacto' && normalizar(a.patron) === normTexto)
  if (exactos.length > 0) {
    const claves = new Set(exactos.map((a) => a.clave))
    if (claves.size > 1) return null
    return { imageUrl: exactos[0].imageUrl, alimentoId: `generico:${exactos[0].clave}` }
  }

  const prefijos = catalogoAlias.filter((a) => {
    if (a.tipo !== 'prefijo') return false
    const patron = normalizar(a.patron)
    if (!patron) return false
    return normTexto === patron || normTexto.startsWith(`${patron} `) || normTexto.startsWith(`${patron}:`)
  })
  if (prefijos.length === 0) return null

  const maxLen = Math.max(...prefijos.map((a) => normalizar(a.patron).length))
  const masLargos = prefijos.filter((a) => normalizar(a.patron).length === maxLen)
  const claves = new Set(masLargos.map((a) => a.clave))
  if (claves.size > 1) return null

  return { imageUrl: masLargos[0].imageUrl, alimentoId: `generico:${masLargos[0].clave}` }
}

// Reglas en orden — ver PASO 2 del prompt para el detalle de cada una.
// Nunca elige al azar: ambigüedad en cualquier paso = null.
export function resolverImagenTextoLibre(
  texto: string,
  catalogo: AlimentoConImagen[],
  catalogoAlias: AliasConImagen[] = [],
): ResultadoResolucion | null {
  const nombreExtraido = extraerNombre(texto)
  const normTexto = normalizar(nombreExtraido)
  if (!normTexto) return null

  const porAlias = resolverImagenPorAlias(normTexto, catalogoAlias)
  if (porAlias) return porAlias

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
