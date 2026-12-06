// Lógica pura de "Unificar fichas" — sin Supabase, testeable. Las rutas en
// src/app/api/pacientes/[id]/duplicados y unificar/* son las únicas con
// dependencia de red/DB; acá solo transformación de datos.
//
// Las claves de CAMPOS_COMPARABLES son columnas reales y vigentes de
// `pacientes` (las que usa PacienteDetalle.tsx hoy) — a propósito NO incluye
// las columnas legacy duplicadas que existen en la tabla pero no usa ninguna
// pantalla (obra_social_plan, obra_social_autorizacion, modalidad_sesion,
// frecuencia_sesion, honorario_sesion, notas_evolucion, diagnostico_codigo/
// descripcion/gravedad, tipo_documento, sexo, enpeso_id) ni las que la RPC
// unificar_pacientes resuelve siempre en bloque sin pedir elección (grupo de
// diagnóstico, avatar, WhatsApp — ver 025_unificar_fichas_pacientes.sql).
import {
  normalizarDni,
  nombreCompatible,
  telefonosCoinciden,
  emailsCoinciden,
} from '@/lib/pacientes/duplicados'
import type { Paciente } from '@/types/database'

export type CampoComparable = { key: string; label: string }

export const CAMPOS_COMPARABLES: CampoComparable[] = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'apellido', label: 'Apellido' },
  { key: 'dni', label: 'DNI' },
  { key: 'fecha_nacimiento', label: 'Fecha de nacimiento' },
  { key: 'telefono', label: 'Teléfono' },
  { key: 'email', label: 'Email' },
  { key: 'genero', label: 'Género' },
  { key: 'nacionalidad', label: 'Nacionalidad' },
  { key: 'estado_civil', label: 'Estado civil' },
  { key: 'domicilio', label: 'Domicilio' },
  { key: 'ocupacion', label: 'Ocupación' },
  { key: 'contacto_emergencia_nombre', label: 'Contacto de emergencia (nombre)' },
  { key: 'contacto_emergencia_telefono', label: 'Contacto de emergencia (teléfono)' },
  { key: 'modalidad_tratamiento', label: 'Modalidad' },
  { key: 'frecuencia_sesiones', label: 'Frecuencia' },
  { key: 'honorarios', label: 'Honorario' },
  { key: 'moneda_preferida', label: 'Moneda' },
  { key: 'cobrar_inasistencias', label: 'Política de inasistencias' },
]

// Textos clínicos libres — nunca se eligen, la RPC los une sola si ambas
// fichas tienen contenido y difiere (ver g_texto en la migración).
export const CAMPOS_TEXTO_LIBRE: CampoComparable[] = [
  { key: 'notas', label: 'Notas de evolución' },
  { key: 'motivo_consulta', label: 'Motivo de consulta' },
]

export type FichaParaComparar = Pick<
  Paciente,
  | 'nombre' | 'apellido' | 'dni' | 'fecha_nacimiento' | 'telefono' | 'email' | 'genero'
  | 'nacionalidad' | 'estado_civil' | 'domicilio' | 'ocupacion'
  | 'contacto_emergencia_nombre' | 'contacto_emergencia_telefono'
  | 'modalidad_tratamiento' | 'frecuencia_sesiones' | 'honorarios' | 'moneda_preferida'
  | 'cobrar_inasistencias' | 'notas' | 'motivo_consulta'
  | 'obra_social' | 'os_nombre_libre' | 'os_config_id'
>

function estaVacio(valor: unknown): boolean {
  if (valor === null || valor === undefined) return true
  if (typeof valor === 'string' && valor.trim() === '') return true
  return false
}

function sonIguales(a: unknown, b: unknown): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') return !!a === !!b
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b)
  return String(a ?? '').trim() === String(b ?? '').trim()
}

export type CampoDiferente = { key: string; label: string; valorActual: unknown; valorOtra: unknown }
export type CampoCompletado = { key: string; label: string; valor: unknown; desde: 'actual' | 'otra' }
export type CampoIgual = { key: string; label: string; valor: unknown }

export type GrupoObraSocial =
  | { estado: 'igual' | 'completa_actual' | 'completa_otra'; valorActual: string | null; valorOtra: string | null }
  | { estado: 'difieren'; valorActual: string; valorOtra: string }
  | null // ambas vacías — nada para mostrar

export type ResultadoComparacion = {
  difieren: CampoDiferente[]
  completanSolos: CampoCompletado[]
  iguales: CampoIgual[]
  obraSocial: GrupoObraSocial
  textoLibreUnido: CampoComparable[]
}

function primerNoVacio(...valores: (string | null | undefined)[]): string {
  for (const v of valores) {
    if (v != null && v.trim() !== '') return v.trim()
  }
  return ''
}

function normalizarOs(f: Pick<FichaParaComparar, 'os_config_id' | 'obra_social' | 'os_nombre_libre'>): string {
  return primerNoVacio(f.os_config_id, f.obra_social, f.os_nombre_libre).toLowerCase()
}

function etiquetaOs(f: Pick<FichaParaComparar, 'obra_social' | 'os_nombre_libre'>): string | null {
  const v = primerNoVacio(f.obra_social, f.os_nombre_libre)
  return v || null
}

// Mismo criterio que usa unificar_pacientes para decidir si el grupo de obra
// social necesita elección — ver os_q/os_a en la migración.
export function resolverGrupoObraSocial(actual: FichaParaComparar, otra: FichaParaComparar): GrupoObraSocial {
  const osActual = normalizarOs(actual)
  const osOtra = normalizarOs(otra)
  const valorActual = etiquetaOs(actual)
  const valorOtra = etiquetaOs(otra)

  if (osActual === '' && osOtra === '') return null
  if (osActual === '' && osOtra !== '') return { estado: 'completa_otra', valorActual, valorOtra }
  if (osActual !== '' && osOtra === '') return { estado: 'completa_actual', valorActual, valorOtra }
  if (osActual === osOtra) return { estado: 'igual', valorActual, valorOtra }
  return { estado: 'difieren', valorActual: valorActual ?? '', valorOtra: valorOtra ?? '' }
}

// Separa los campos comparables en los tres grupos del paso 2 del diseño:
// difieren (hay que elegir), se completan solos (uno vacío) e iguales (nada
// que hacer). Campos vacíos en ambos lados se omiten — no hay nada que
// mostrar ni que decidir.
export function categorizarCampos(actual: FichaParaComparar, otra: FichaParaComparar): ResultadoComparacion {
  const difieren: CampoDiferente[] = []
  const completanSolos: CampoCompletado[] = []
  const iguales: CampoIgual[] = []

  for (const { key, label } of CAMPOS_COMPARABLES) {
    const valorActual = (actual as unknown as Record<string, unknown>)[key]
    const valorOtra = (otra as unknown as Record<string, unknown>)[key]
    const vaciaActual = estaVacio(valorActual)
    const vaciaOtra = estaVacio(valorOtra)

    if (vaciaActual && vaciaOtra) continue
    if (vaciaActual && !vaciaOtra) { completanSolos.push({ key, label, valor: valorOtra, desde: 'otra' }); continue }
    if (!vaciaActual && vaciaOtra) { completanSolos.push({ key, label, valor: valorActual, desde: 'actual' }); continue }
    if (sonIguales(valorActual, valorOtra)) { iguales.push({ key, label, valor: valorActual }); continue }
    difieren.push({ key, label, valorActual, valorOtra })
  }

  const textoLibreUnido = CAMPOS_TEXTO_LIBRE.filter(({ key }) => {
    const va = (actual as unknown as Record<string, unknown>)[key]
    const vo = (otra as unknown as Record<string, unknown>)[key]
    return !estaVacio(va) && !estaVacio(vo) && !sonIguales(va, vo)
  })

  return { difieren, completanSolos, iguales, obraSocial: resolverGrupoObraSocial(actual, otra), textoLibreUnido }
}

export type LadoEleccion = 'actual' | 'otra'

// Traduce las elecciones de la UI (siempre relativas a "ficha actual"/"otra
// ficha", fijas según desde dónde se abrió el flujo) a lo que espera la RPC
// (relativo a "queda"/"absorbida", que puede ser cualquiera de las dos según
// lo que se elija en "Qué ficha queda"). Si "ficha actual" es la que queda,
// elegir "actual" para un campo es elegir "queda"; si "otra ficha" es la que
// queda, es al revés.
export function armarElecciones(
  selecciones: Record<string, LadoEleccion>,
  fichaActualEsQueda: boolean,
): Record<string, 'queda' | 'absorbida'> {
  const resultado: Record<string, 'queda' | 'absorbida'> = {}
  for (const [key, lado] of Object.entries(selecciones)) {
    const esQueda = (lado === 'actual') === fichaActualEsQueda
    resultado[key] = esQueda ? 'queda' : 'absorbida'
  }
  return resultado
}

export function pluralizar(cantidad: number, singular: string, plural: string): string {
  return cantidad === 1 ? singular : plural
}

// resumen_ficha_paciente devuelve {tabla: cantidad} genérico (una entrada
// por cada tabla con FK a pacientes que tenga al menos un registro). Para
// el paso 2 (conteo compacto) y el paso 3 ("Qué se mueve") solo 4 interesan
// con nombre propio — el resto se suma en "otros".
export type ResumenFicha = { turnos: number; notasClinicas: number; cobros: number; archivos: number; otros: number }

const TABLA_A_CAMPO: Record<string, keyof Omit<ResumenFicha, 'otros'>> = {
  turnos: 'turnos',
  notas_clinicas: 'notasClinicas',
  cobros: 'cobros',
  archivos_paciente: 'archivos',
}

export function bucketizarResumen(resumen: Record<string, number>): ResumenFicha {
  const resultado: ResumenFicha = { turnos: 0, notasClinicas: 0, cobros: 0, archivos: 0, otros: 0 }
  for (const [tabla, cantidad] of Object.entries(resumen)) {
    const campo = TABLA_A_CAMPO[tabla]
    if (campo) resultado[campo] += cantidad
    else resultado.otros += cantidad
  }
  return resultado
}

// "Otros registros" en el paso 3 ("Qué se mueve") — a diferencia de las 4
// categorías con nombre propio, que siempre se muestran (con "No hay nada
// para mover" si corresponde), esta fila solo aparece si hay algo que
// mostrar de alguna de las dos fichas.
export function totalOtrosRegistros(resumenQueda: ResumenFicha, resumenAbsorbida: ResumenFicha): number {
  return resumenQueda.otros + resumenAbsorbida.otros
}

export function mostrarOtrosRegistros(resumenQueda: ResumenFicha, resumenAbsorbida: ResumenFicha): boolean {
  return totalOtrosRegistros(resumenQueda, resumenAbsorbida) > 0
}

// "Posibles duplicados" (paso 1) — a diferencia de elegirPacienteExistente
// (duplicados.ts), que elige UNA mejor coincidencia para el dedupe
// automático de la reserva pública, acá se listan TODAS las fichas que
// matchean por algún motivo, con sus motivos, para que el profesional
// revise y decida — más permisivo a propósito (incluye candidatas con DNI
// distinto, marcadas con el chip de bloqueo, en vez de excluirlas).
export type MotivoMatch = 'dni' | 'telefono' | 'nombre' | 'email'

export const MOTIVO_LABEL: Record<MotivoMatch, string> = {
  dni: 'Mismo DNI',
  telefono: 'Mismo teléfono',
  nombre: 'Mismo nombre',
  email: 'Mismo email',
}

export type DatosPacienteMatch = {
  nombre: string
  apellido: string
  dni: string | null
  telefono: string | null
  email: string | null
}

export function motivosYBloqueo(
  actual: DatosPacienteMatch,
  candidato: DatosPacienteMatch,
): { motivos: MotivoMatch[]; dniDistinto: boolean } {
  const dniActual = normalizarDni(actual.dni)
  const dniCandidato = normalizarDni(candidato.dni)

  const motivos: MotivoMatch[] = []
  if (dniActual && dniCandidato && dniActual === dniCandidato) motivos.push('dni')
  if (telefonosCoinciden(actual.telefono, candidato.telefono)) motivos.push('telefono')
  if (nombreCompatible(actual.nombre, actual.apellido, candidato.nombre, candidato.apellido)) motivos.push('nombre')
  if (emailsCoinciden(actual.email, candidato.email)) motivos.push('email')

  const dniDistinto = !!dniActual && !!dniCandidato && dniActual !== dniCandidato

  return { motivos, dniDistinto }
}

// Mapeo de los errores que lanza unificar_pacientes (ver migración) a
// mensajes en español seguros para mostrar al profesional.
export type CodigoErrorUnificar =
  | 'fusion_dni_distinto'
  | 'fusion_misma_ficha'
  | 'fusion_ficha_no_encontrada'
  | 'fusion_eleccion_invalida'
  | 'desconocido'

export function mapearErrorUnificar(mensaje: string | null | undefined): { codigo: CodigoErrorUnificar; mensaje: string } {
  const texto = mensaje ?? ''
  if (texto.includes('fusion_dni_distinto')) {
    return { codigo: 'fusion_dni_distinto', mensaje: 'Las fichas tienen DNI distinto — no se pueden unificar así.' }
  }
  if (texto.includes('fusion_misma_ficha')) {
    return { codigo: 'fusion_misma_ficha', mensaje: 'No se puede unificar una ficha con ella misma.' }
  }
  if (texto.includes('fusion_ficha_no_encontrada')) {
    return { codigo: 'fusion_ficha_no_encontrada', mensaje: 'No encontramos una de las dos fichas.' }
  }
  if (texto.includes('fusion_eleccion_invalida')) {
    return { codigo: 'fusion_eleccion_invalida', mensaje: 'Una de las elecciones enviadas no es válida.' }
  }
  return { codigo: 'desconocido', mensaje: 'No pudimos unificar las fichas.' }
}
