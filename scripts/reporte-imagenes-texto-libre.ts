// PASO 4 — Reporte de solo lectura (no modifica nada): cuántos ítems de
// texto libre en planes alimentarios modo "simple" cruzan con una imagen
// ya generada del Vademécum, y los 30 cruces más frecuentes para revisión
// manual. Usa la misma resolverImagenTextoLibre() que corre en producción
// (src/lib/texto-libre-imagen.ts) — no reimplementa la lógica.
//
// Uso: npx tsx scripts/reporte-imagenes-texto-libre.ts
// Necesita en el entorno: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from '@supabase/supabase-js'
import { resolverImagenTextoLibre, normalizar, extraerNombre, type AlimentoConImagen } from '../src/lib/texto-libre-imagen'

async function main() {
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
  const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error('Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY en el entorno. Abortando.')
    process.exit(1)
  }
  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  const { data: catalogoRaw } = await db
    .from('vademecum_alimentos')
    .select('id, fuente, nombre, image_url')
    .eq('image_status', 'ready')
    .not('image_url', 'is', null)
  const catalogo: AlimentoConImagen[] = (catalogoRaw ?? [])
    .filter((a) => !!a.image_url)
    .map((a) => ({ id: String(a.id), fuente: a.fuente, nombre: a.nombre, imageUrl: a.image_url as string }))

  // Todos los ítems texto_libre de planes modo 'simple' — paginado por si
  // supera el límite de fila por consulta de supabase-js (1000 por default).
  type Fila = { contenido_texto: string | null; comida_id: { plan_id: string } | null }
  const items: { contenido_texto: string }[] = []
  let desde = 0
  const PAGE = 1000
  while (true) {
    const { data, error } = await db
      .from('plan_comida_items')
      .select('contenido_texto, plan_comidas!inner(planes_alimentarios!inner(modo))')
      .eq('tipo', 'texto_libre')
      .eq('plan_comidas.planes_alimentarios.modo', 'simple')
      .not('contenido_texto', 'is', null)
      .range(desde, desde + PAGE - 1)
    if (error) {
      console.error('Error leyendo plan_comida_items:', error)
      process.exit(1)
    }
    if (!data || data.length === 0) break
    for (const row of data as any[]) {
      const texto = (row.contenido_texto ?? '').trim()
      if (texto) items.push({ contenido_texto: texto })
    }
    if (data.length < PAGE) break
    desde += PAGE
  }

  const porTexto = new Map<string, { texto: string; n: number }>()
  for (const it of items) {
    const key = it.contenido_texto.toLowerCase()
    const prev = porTexto.get(key)
    if (prev) prev.n++
    else porTexto.set(key, { texto: it.contenido_texto, n: 1 })
  }

  // Reimplementación solo diagnóstica (no se usa en producción) de la
  // generación de candidatos de la regla (b), para detectar si un match
  // necesitó el tie-break de la regla (c) (ambigüedad real resuelta por
  // preferencia crudo/fresco) — eso sí es motivo de revisión manual, a
  // diferencia de un match por regla (b) sin ambigüedad (comportamiento
  // esperado, no un caso dudoso).
  function candidatosRuleB(normTexto: string): AlimentoConImagen[] {
    const tokens = normTexto.split(' ').filter(Boolean)
    const primera = tokens[0]
    const restantes = tokens.slice(1)
    return catalogo.filter((a) => {
      if (a.fuente !== 'argenfood') return false
      const segmentos = a.nombre.split(',').map((s) => normalizar(s.trim()))
      if (segmentos[0] !== primera) return false
      const resto = segmentos.slice(1).join(' ')
      return restantes.every((t) => resto.includes(t))
    })
  }

  type Resultado = { texto: string; n: number; alimentoNombre: string; alimentoId: string; dudoso: boolean; motivo: string }
  const matches: Resultado[] = []
  let itemsConMatch = 0
  let textosConMatch = 0

  for (const { texto, n } of Array.from(porTexto.values())) {
    const r = resolverImagenTextoLibre(texto, catalogo)
    if (!r) continue
    textosConMatch++
    itemsConMatch += n
    const alimento = catalogo.find((a) => a.id === r.alimentoId)!
    const normTexto = normalizar(extraerNombre(texto))

    const exactos = catalogo.filter((a) => normalizar(a.nombre) === normTexto)
    let dudoso = false
    let motivo = ''
    if (exactos.length !== 1) {
      const candidatosB = candidatosRuleB(normTexto)
      if (candidatosB.length > 1) {
        dudoso = true
        motivo = `tie-break entre ${candidatosB.length} candidatos: ${candidatosB.map((c) => c.nombre).join(' / ')}`
      } else if (normTexto.length <= 4) {
        dudoso = true
        motivo = 'nombre extraído muy corto/genérico'
      }
    }
    matches.push({ texto, n, alimentoNombre: alimento.nombre, alimentoId: alimento.id, dudoso, motivo })
  }

  matches.sort((a, b) => b.n - a.n)

  console.log('=== Catálogo con imagen ===')
  console.log(`${catalogo.length} alimentos (image_status='ready', image_url presente)`)
  console.log()
  console.log('=== Planes modo "simple" — ítems texto_libre ===')
  console.log(`Items totales: ${items.length}`)
  console.log(`Textos distintos (normalizados a minúsculas): ${porTexto.size}`)
  console.log(`Textos distintos que cruzan con una imagen: ${textosConMatch}`)
  console.log(`Items que cruzan con una imagen: ${itemsConMatch}`)
  console.log()
  console.log('=== Top 30 cruces más frecuentes (texto → alimento) ===')
  for (const m of matches.slice(0, 30)) {
    const flag = m.dudoso ? `  ⚠ DUDOSO (${m.motivo})` : ''
    console.log(`n=${m.n}\t"${m.texto}" → [${m.alimentoId}] ${m.alimentoNombre}${flag}`)
  }
  console.log()
  const dudosos = matches.filter((m) => m.dudoso)
  console.log(`=== Cruces marcados como dudosos (revisar manualmente): ${dudosos.length} de ${matches.length} ===`)
  for (const m of dudosos) {
    console.log(`n=${m.n}\t"${m.texto}" → [${m.alimentoId}] ${m.alimentoNombre}  (${m.motivo})`)
  }
}

main()
