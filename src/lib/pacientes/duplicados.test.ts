// Corre con: npx tsx --test
// Casos reales de la reserva pública que motivaron reescribir
// elegirPacienteExistente() — nunca debe reusar una ficha solo por email,
// teléfono, nombre o DNI por separado (ver duplicados.ts para las reglas).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elegirPacienteExistente, type CandidatoDedupe, type DatosReservaDedupe } from './duplicados'

function candidato(c: Partial<CandidatoDedupe> & { id: string }): CandidatoDedupe {
  return {
    nombre: '',
    apellido: '',
    dni: null,
    email: null,
    telefono: null,
    activo: true,
    created_at: '2020-01-01T00:00:00Z',
    ...c,
  }
}

test('madre e hijo con mismo email y DNI distinto: nunca reusa la ficha de la madre', () => {
  const madre = candidato({ id: 'madre', nombre: 'Laura', apellido: 'Gómez', dni: '20111222', email: 'familia@gmail.com' })
  const reservaHijo: DatosReservaDedupe = { nombre: 'Tomás', apellido: 'Gómez', dni: '45333444', email: 'familia@gmail.com', telefono: null }

  assert.equal(elegirPacienteExistente([madre], reservaHijo), null)
})

test('hijo sin DNI, mismo email que la madre: nombre distinto no alcanza, no reusa', () => {
  const madre = candidato({ id: 'madre', nombre: 'Laura', apellido: 'Gómez', dni: '20111222', email: 'familia@gmail.com' })
  const reservaHijo: DatosReservaDedupe = { nombre: 'Tomás', apellido: 'Gómez', dni: null, email: 'familia@gmail.com', telefono: null }

  assert.equal(elegirPacienteExistente([madre], reservaHijo), null)
})

test('la misma persona sin DNI de ningún lado, con nombre compatible y mismo email, sí reusa', () => {
  const paciente = candidato({ id: 'paciente', nombre: 'Laura', apellido: 'Gómez', dni: null, email: 'laura@gmail.com' })
  const reserva: DatosReservaDedupe = { nombre: 'Laura', apellido: 'Gómez', dni: null, email: 'laura@gmail.com', telefono: null }

  assert.equal(elegirPacienteExistente([paciente], reserva)?.id, 'paciente')
})

test('ficha sin DNI ni email, mismo nombre y teléfono (últimos 8 dígitos): reusa', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'Pedro', apellido: 'Suárez', dni: null, email: null, telefono: '011-4555-1234' })
  const reserva: DatosReservaDedupe = { nombre: 'Pedro', apellido: 'Suárez', dni: null, email: 'otro@mail.com', telefono: '4555-1234' }

  assert.equal(elegirPacienteExistente([ficha], reserva)?.id, 'ficha')
})

test('teléfono con menos de 8 dígitos nunca cuenta como coincidencia', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'Pedro', apellido: 'Suárez', dni: null, email: null, telefono: '1234567' })
  const reserva: DatosReservaDedupe = { nombre: 'Pedro', apellido: 'Suárez', dni: null, email: null, telefono: '1234567' }

  assert.equal(elegirPacienteExistente([ficha], reserva), null)
})

test('mismo DNI con nombre distinto: nunca reusa solo por DNI', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'Carla', apellido: 'Díaz', dni: '30999888', email: 'carla@mail.com' })
  const reserva: DatosReservaDedupe = { nombre: 'Martín', apellido: 'Paz', dni: '30999888', email: 'martin@mail.com', telefono: null }

  assert.equal(elegirPacienteExistente([ficha], reserva), null)
})

test('"María Belén Muñiz" vs "Belén Muñiz" con mismo email: nombre compatible, reusa', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'María Belén', apellido: 'Muñiz', dni: null, email: 'belen@mail.com' })
  const reserva: DatosReservaDedupe = { nombre: 'Belén', apellido: 'Muñiz', dni: null, email: 'belen@mail.com', telefono: null }

  assert.equal(elegirPacienteExistente([ficha], reserva)?.id, 'ficha')
})

test('"María Belén Muñiz" vs "Belén Muñiz" sin email ni teléfono en común: no alcanza', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'María Belén', apellido: 'Muñiz', dni: null, email: 'a@mail.com', telefono: '1111-1111' })
  const reserva: DatosReservaDedupe = { nombre: 'Belén', apellido: 'Muñiz', dni: null, email: 'b@mail.com', telefono: '2222-2222' }

  assert.equal(elegirPacienteExistente([ficha], reserva), null)
})

test('mismo nombre sin email ni teléfono coincidentes: nunca reusa solo por nombre', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'Jorge', apellido: 'López', dni: null, email: 'jorge.viejo@mail.com', telefono: '4000-0000' })
  const reserva: DatosReservaDedupe = { nombre: 'Jorge', apellido: 'López', dni: null, email: 'jorge.nuevo@mail.com', telefono: '5000-0000' }

  assert.equal(elegirPacienteExistente([ficha], reserva), null)
})

test('apodos/similitud aproximada no cuentan como nombre compatible ("Pepe" no es "José")', () => {
  const ficha = candidato({ id: 'ficha', nombre: 'José', apellido: 'Fernández', dni: null, email: 'jose@mail.com' })
  const reserva: DatosReservaDedupe = { nombre: 'Pepe', apellido: 'Fernández', dni: null, email: 'jose@mail.com', telefono: null }

  assert.equal(elegirPacienteExistente([ficha], reserva), null)
})

test('entre varios matches, prioriza DNI+nombre sobre nombre+contacto', () => {
  const porContacto = candidato({ id: 'porContacto', nombre: 'Ana', apellido: 'Ruiz', dni: null, email: 'ana@mail.com', created_at: '2019-01-01T00:00:00Z' })
  const porDni = candidato({ id: 'porDni', nombre: 'Ana', apellido: 'Ruiz', dni: '28000111', email: 'otro@mail.com', created_at: '2021-06-01T00:00:00Z' })
  const reserva: DatosReservaDedupe = { nombre: 'Ana', apellido: 'Ruiz', dni: '28000111', email: 'ana@mail.com', telefono: null }

  assert.equal(elegirPacienteExistente([porContacto, porDni], reserva)?.id, 'porDni')
})

test('entre matches del mismo tipo, prioriza el activo aunque sea más nuevo', () => {
  const inactivaVieja = candidato({ id: 'inactivaVieja', nombre: 'Rocío', apellido: 'Paz', dni: null, email: 'rocio@mail.com', activo: false, created_at: '2018-01-01T00:00:00Z' })
  const activaNueva = candidato({ id: 'activaNueva', nombre: 'Rocío', apellido: 'Paz', dni: null, email: 'rocio@mail.com', activo: true, created_at: '2022-01-01T00:00:00Z' })

  const reserva: DatosReservaDedupe = { nombre: 'Rocío', apellido: 'Paz', dni: null, email: 'rocio@mail.com', telefono: null }

  assert.equal(elegirPacienteExistente([inactivaVieja, activaNueva], reserva)?.id, 'activaNueva')
})

test('entre matches del mismo tipo y misma actividad, prioriza el más antiguo', () => {
  const vieja = candidato({ id: 'vieja', nombre: 'Rocío', apellido: 'Paz', dni: null, email: 'rocio@mail.com', activo: true, created_at: '2018-01-01T00:00:00Z' })
  const nueva = candidato({ id: 'nueva', nombre: 'Rocío', apellido: 'Paz', dni: null, email: 'rocio@mail.com', activo: true, created_at: '2022-01-01T00:00:00Z' })

  const reserva: DatosReservaDedupe = { nombre: 'Rocío', apellido: 'Paz', dni: null, email: 'rocio@mail.com', telefono: null }

  assert.equal(elegirPacienteExistente([nueva, vieja], reserva)?.id, 'vieja')
})

test('sin ningún candidato, no matchea nada', () => {
  const reserva: DatosReservaDedupe = { nombre: 'Nadie', apellido: 'Registrado', dni: null, email: 'nadie@mail.com', telefono: null }
  assert.equal(elegirPacienteExistente([], reserva), null)
})
