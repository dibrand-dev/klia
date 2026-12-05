// Normalización y matching puro para detección de pacientes duplicados —
// reusado entre /api/pacientes/verificar-duplicado y los 3 puntos de la
// reserva pública que crean o reusan un paciente (booking/crear,
// booking/mp-preferencia, crear-reserva-desde-pago). buscarCandidatosDedupe
// es la única parte con dependencia de Supabase (paginada, ver más abajo).

import type { serviceClient } from '@/lib/supabase/service'

export function normalizarDni(dni: string | null | undefined): string | null {
  if (!dni) return null
  const digitos = dni.replace(/\D/g, '')
  return digitos.length > 0 ? digitos : null
}

export function normalizarEmail(email: string | null | undefined): string | null {
  if (!email) return null
  const limpio = email.trim().toLowerCase()
  return limpio.length > 0 ? limpio : null
}

// Para usar un valor como filtro ilike sin que %, _ o \ actúen como comodín/escape.
export function escaparIlike(valor: string): string {
  return valor.replace(/[\\%_]/g, (c) => `\\${c}`)
}

// Sin tildes, minúsculas, espacios internos colapsados y recortados en los
// bordes — para comparar "María José" contra "maria   jose" como la misma
// persona.
export function normalizarNombre(nombre: string | null | undefined): string {
  if (!nombre) return ''
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

function palabrasNombre(nombre: string | null | undefined): string[] {
  return normalizarNombre(nombre).split(' ').filter(Boolean)
}

// Apellido igual (normalizado) y las palabras del nombre más corto todas
// contenidas en las del más largo — "María Belén" = "Belén", pero no
// aproximado ni por apodos: "Pepe" no matchea "José".
export function nombreCompatible(
  nombreA: string | null | undefined,
  apellidoA: string | null | undefined,
  nombreB: string | null | undefined,
  apellidoB: string | null | undefined,
): boolean {
  const apellidoNormA = normalizarNombre(apellidoA)
  const apellidoNormB = normalizarNombre(apellidoB)
  if (!apellidoNormA || apellidoNormA !== apellidoNormB) return false

  const palabrasA = palabrasNombre(nombreA)
  const palabrasB = palabrasNombre(nombreB)
  if (palabrasA.length === 0 || palabrasB.length === 0) return false

  const [cortas, largas] = palabrasA.length <= palabrasB.length ? [palabrasA, palabrasB] : [palabrasB, palabrasA]
  return cortas.every((p) => largas.includes(p))
}

// Últimos 8 dígitos — con menos de 8 en cualquiera de los dos, no cuenta
// como coincidencia (evita falsos positivos con números cortos/incompletos).
export function telefonosCoinciden(a: string | null | undefined, b: string | null | undefined): boolean {
  const digitosA = (a ?? '').replace(/\D/g, '')
  const digitosB = (b ?? '').replace(/\D/g, '')
  if (digitosA.length < 8 || digitosB.length < 8) return false
  return digitosA.slice(-8) === digitosB.slice(-8)
}

export function emailsCoinciden(a: string | null | undefined, b: string | null | undefined): boolean {
  const normA = normalizarEmail(a)
  const normB = normalizarEmail(b)
  return !!normA && !!normB && normA === normB
}

export type CandidatoDedupe = {
  id: string
  nombre: string
  apellido: string
  dni: string | null
  email: string | null
  telefono: string | null
  activo: boolean
  created_at: string
}

export type DatosReservaDedupe = {
  nombre: string
  apellido: string
  dni: string | null
  email: string | null
  telefono: string | null
}

type TipoMatch = 'dni_nombre' | 'nombre_contacto'

// Evalúa UN candidato contra la reserva. Reglas, en orden — nunca reusa solo
// por email, teléfono, nombre o DNI por separado:
// 1. Si ambos tienen DNI y son distintos: excluido, sin importar el resto
//    (aunque coincidan email/teléfono — es evidencia de que son personas
//    distintas, pesa más que cualquier otra señal).
// 2. DNI igual (ambos presentes) + nombre compatible: match fuerte.
// 3. Nombre compatible + (email o teléfono coincide), y a la ficha o a la
//    reserva le falta el DNI (si ambos lo tuvieran y fuera igual, ya habría
//    matcheado en la regla 2; si ambos lo tuvieran y fuera distinto, ya se
//    excluyó en la regla 1 — esta regla es solo para cuando falta el dato).
// 4. Cualquier otro caso: no matchea (se crea/queda una ficha nueva).
function evaluarCandidato(candidato: CandidatoDedupe, reserva: DatosReservaDedupe): TipoMatch | null {
  const dniCandidato = normalizarDni(candidato.dni)
  const dniReserva = normalizarDni(reserva.dni)

  if (dniCandidato && dniReserva && dniCandidato !== dniReserva) return null

  const nombresOk = nombreCompatible(reserva.nombre, reserva.apellido, candidato.nombre, candidato.apellido)

  if (dniCandidato && dniReserva && dniCandidato === dniReserva && nombresOk) {
    return 'dni_nombre'
  }

  const faltaDni = !dniCandidato || !dniReserva
  if (nombresOk && faltaDni) {
    const contactoOk = emailsCoinciden(candidato.email, reserva.email) || telefonosCoinciden(candidato.telefono, reserva.telefono)
    if (contactoOk) return 'nombre_contacto'
  }

  return null
}

// Elegir qué paciente existente reusar — recibe TODA la cartera del
// profesional (sin pre-filtrar por email, a diferencia de la versión
// anterior: filtrar antes por email era justo lo que permitía que una madre
// y su hijo con el mismo email terminaran compartiendo ficha). Nunca crea uno
// nuevo si hay un match válido. Entre varios matches: primero DNI+nombre,
// después activos, después el más antiguo.
export function elegirPacienteExistente<T extends CandidatoDedupe>(
  candidatos: T[],
  reserva: DatosReservaDedupe,
): T | null {
  const evaluados = candidatos
    .map((candidato) => ({ candidato, resultado: evaluarCandidato(candidato, reserva) }))
    .filter((e): e is { candidato: T; resultado: TipoMatch } => e.resultado !== null)

  if (evaluados.length === 0) return null

  evaluados.sort((a, b) => {
    if (a.resultado !== b.resultado) return a.resultado === 'dni_nombre' ? -1 : 1
    if (a.candidato.activo !== b.candidato.activo) return a.candidato.activo ? -1 : 1
    return a.candidato.created_at.localeCompare(b.candidato.created_at)
  })

  return evaluados[0].candidato
}

const PAGE_SIZE = 1000

// Trae TODA la cartera de pacientes del profesional (activos e inactivos —
// el dedupe tiene que poder encontrar y reactivar uno inactivo) paginando de
// 1000 en 1000, porque PostgREST corta ahí por default sin esto. select
// permite que cada call site agregue sus propias columnas (ej. obra_social)
// sin duplicar la paginación en cada uno — siempre debe incluir, como
// mínimo, las columnas de CandidatoDedupe.
export async function buscarCandidatosDedupe<T extends CandidatoDedupe>(
  db: ReturnType<typeof serviceClient>,
  terapeutaId: string,
  select: string,
): Promise<T[]> {
  const candidatos: T[] = []
  let from = 0

  while (true) {
    const { data, error } = await db
      .from('pacientes')
      .select(select)
      .eq('terapeuta_id', terapeutaId)
      .order('id')
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw error

    candidatos.push(...((data ?? []) as unknown as T[]))
    if (!data || data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  return candidatos
}
