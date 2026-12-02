// PASO 4 — Reporte de solo lectura (no modifica nada): cuántos ítems de
// texto libre en planes alimentarios modo "simple" cruzan con una imagen
// ya generada del Vademécum, y los 30 cruces más frecuentes para revisión
// manual. Usa la misma resolverImagenTextoLibre() que corre en producción
// (src/lib/texto-libre-imagen.ts) — no reimplementa la lógica.
//
// Uso: npx tsx scripts/reporte-imagenes-texto-libre.ts
// Necesita en el entorno: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from '@supabase/supabase-js'
import { resolverImagenTextoLibre, normalizar, extraerNombre, type AlimentoConImagen, type AliasConImagen } from '../src/lib/texto-libre-imagen'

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

  // --- Imágenes genéricas por alias — cobertura proyectada ---
  // Se asume que todas las claves de alimento_imagenes_genericas ya están
  // 'ready' (puede que todavía no se haya generado ninguna imagen real al
  // momento de correr este reporte) para medir el impacto esperado antes
  // de generar nada. Tolerante a que las tablas no existan todavía en este
  // entorno (igual que obtenerAliasConImagen en producción).
  let genericasRaw: { clave: string; image_url: string | null }[] = []
  let aliasRaw: { patron: string; tipo: string; clave: string }[] = []
  try {
    const [{ data: g, error: errorG }, { data: a, error: errorA }] = await Promise.all([
      db.from('alimento_imagenes_genericas').select('clave, image_url'),
      db.from('alimento_imagenes_alias').select('patron, tipo, clave'),
    ])
    if (errorG) throw errorG
    if (errorA) throw errorA
    genericasRaw = g ?? []
    aliasRaw = a ?? []
  } catch (err) {
    console.log()
    console.log('=== Imágenes genéricas por alias ===')
    console.log('Tablas alimento_imagenes_genericas/alias no disponibles en este entorno todavía — se omite esta sección.', err)
    return
  }

  const clavesExistentes = new Set(genericasRaw.map((g) => g.clave))
  const catalogoAlias: AliasConImagen[] = aliasRaw
    .filter((a): a is { patron: string; tipo: 'exacto' | 'prefijo'; clave: string } => (a.tipo === 'exacto' || a.tipo === 'prefijo') && clavesExistentes.has(a.clave))
    .map((a) => {
      const generica = genericasRaw.find((g) => g.clave === a.clave)!
      return { clave: a.clave, patron: a.patron, tipo: a.tipo, imageUrl: generica.image_url ?? '(pendiente de generar)' }
    })

  // Prefijos "de riesgo": 1-2 palabras, pueden sobre-matchear platos bastante
  // distintos bajo la misma imagen (ej. 'pollo', 'atun', 'conos de',
  // 'hamburguesas de' — ver prompt de PASO 4).
  function esPrefijoDudoso(patron: string): boolean {
    return normalizar(patron).split(' ').filter(Boolean).length <= 2
  }

  type FilaAlias = { textos: { texto: string; n: number }[]; items: number; patron: string; tipo: string; dudoso: boolean }
  const porClave = new Map<string, FilaAlias>()
  let itemsNuevosPorAlias = 0
  let textosNuevosPorAlias = 0
  const sinCruzarCombinado: { texto: string; n: number }[] = []

  for (const { texto, n } of Array.from(porTexto.values())) {
    const soloVademecum = resolverImagenTextoLibre(texto, catalogo, [])
    const conAlias = resolverImagenTextoLibre(texto, catalogo, catalogoAlias)
    if (conAlias && conAlias.alimentoId.startsWith('generico:')) {
      const clave = conAlias.alimentoId.slice('generico:'.length)
      const aliasFila = catalogoAlias.find((a) => a.clave === clave)!
      const entry = porClave.get(clave) ?? {
        textos: [], items: 0, patron: aliasFila.patron, tipo: aliasFila.tipo,
        dudoso: aliasFila.tipo === 'prefijo' && esPrefijoDudoso(aliasFila.patron),
      }
      entry.textos.push({ texto, n })
      entry.items += n
      porClave.set(clave, entry)
      itemsNuevosPorAlias += n
      textosNuevosPorAlias++
    } else if (!soloVademecum) {
      sinCruzarCombinado.push({ texto, n })
    }
  }
  sinCruzarCombinado.sort((a, b) => b.n - a.n)

  console.log()
  console.log('=== Imágenes genéricas por alias (asumiendo todas las claves "ready") ===')
  console.log(`${clavesExistentes.size} claves, ${catalogoAlias.length} patrones de alias`)
  console.log(`Cobertura nueva por alias (textos que antes NO cruzaban con el vademécum): ${itemsNuevosPorAlias} ítems / ${textosNuevosPorAlias} textos distintos`)
  console.log()
  console.log('--- Cobertura por clave ---')
  const clavesOrdenadas = Array.from(porClave.entries()).sort((a, b) => b[1].items - a[1].items)
  for (const [clave, info] of clavesOrdenadas) {
    const flag = info.dudoso ? '  ⚠ DUDOSO (prefijo genérico de 1-2 palabras — revisar los textos agrupados)' : ''
    console.log(`[${clave}] (${info.tipo} "${info.patron}") — ${info.textos.length} textos, ${info.items} ítems${flag}`)
  }
  console.log()
  console.log('--- Detalle de claves dudosas (textos agrupados bajo el mismo alias) ---')
  for (const [clave, info] of clavesOrdenadas.filter(([, i]) => i.dudoso)) {
    console.log(`\n[${clave}] "${info.patron}":`)
    for (const t of info.textos.sort((a, b) => b.n - a.n).slice(0, 8)) console.log(`  n=${t.n}\t"${t.texto}"`)
    if (info.textos.length > 8) console.log(`  ... y ${info.textos.length - 8} más`)
  }
  console.log()
  console.log(`=== Top 30 textos que SIGUEN sin cruzar (ni vademécum ni alias): ${sinCruzarCombinado.length} textos distintos ===`)
  for (const f of sinCruzarCombinado.slice(0, 30)) console.log(`n=${f.n}\t"${f.texto}"`)
}

main()
