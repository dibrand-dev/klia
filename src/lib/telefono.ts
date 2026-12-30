// Módulo puro: lo usan tanto el navegador como el servidor.

// Esquema de numeración argentino: toda línea (fija o móvil) tiene
// característica + abonado = 10 dígitos. El "0" es el prefijo nacional de
// larga distancia y el "15" es el marcador de móvil que se inserta justo
// después de la característica (2 a 4 dígitos) — ninguno de los dos existe
// en el formato internacional que pide WhatsApp (54 9 + los 10 dígitos).
// Si el texto ya viene en formato internacional (con 54 y/o 9) se lo
// normaliza igual, sin asumir que el usuario lo tipeó "a mano" con 0/15.
export function normalizarTelefonoAR(raw: string | null | undefined): string | null {
  if (!raw) return null
  let d = raw.replace(/\D/g, '')
  if (!d) return null

  if (d.startsWith('54')) d = d.slice(2)
  if (d.startsWith('9')) d = d.slice(1)
  if (d.startsWith('0')) d = d.slice(1)

  if (d.length === 12) {
    // Se prueba cada largo posible de característica (2, 3 o 4 dígitos) y se
    // usa el que, al sacarle el "15", deja exactamente los 10 dígitos
    // (característica + abonado) que exige el esquema de numeración AR.
    for (const largoCaracteristica of [2, 3, 4]) {
      if (d.slice(largoCaracteristica, largoCaracteristica + 2) === '15') {
        d = d.slice(0, largoCaracteristica) + d.slice(largoCaracteristica + 2)
        break
      }
    }
  }

  if (d.length !== 10) return null
  return `549${d}`
}

export const ERROR_TELEFONO = 'Ingresá el número completo con código de área (10 dígitos)'

// El teléfono del profesional es opcional: vacío es válido.
export function telefonoValido(valor: unknown): boolean {
  if (valor == null) return true
  if (typeof valor !== 'string') return false
  return !valor.trim() || normalizarTelefonoAR(valor) !== null
}
