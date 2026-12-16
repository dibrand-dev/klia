// Matching de specialty OSDE contra las especialidades del profesional —
// compartido entre disponibilidades e insertarturno para no duplicar la
// regla (código OSDE hasta 4 dígitos, SNOMED 7+, alcanza con que matchee
// cualquiera de las del profesional).

export type EspecialidadDelProfesional = { codigoOsde: number; nombre: string; snomedCode: string | null }

export function matchSpecialty(
  valor: string,
  especialidadesDelProfesional: EspecialidadDelProfesional[],
): { nombre: string } | null {
  if (!/^\d+$/.test(valor)) return null

  if (valor.length <= 4) {
    const codigo = Number(valor)
    const match = especialidadesDelProfesional.find((e) => e.codigoOsde === codigo)
    return match ? { nombre: match.nombre } : null
  }

  if (valor.length >= 7) {
    // Varios códigos OSDE del profesional pueden compartir el mismo SNOMED —
    // alcanza con que cualquiera matchee. Se toma el primero (orden estable
    // por codigoOsde ascendente, a cargo de quien arma la lista).
    const match = especialidadesDelProfesional.find((e) => e.snomedCode === valor)
    return match ? { nombre: match.nombre } : null
  }

  // 5-6 dígitos: ni formato OSDE (<=4) ni SNOMED (7+) — no definido por la
  // spec, se trata como "no coincide" en vez de inventar una regla.
  return null
}
