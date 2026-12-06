// Corre con: npx tsx --test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  categorizarCampos,
  resolverGrupoObraSocial,
  armarElecciones,
  pluralizar,
  motivosYBloqueo,
  mapearErrorUnificar,
  bucketizarResumen,
  totalOtrosRegistros,
  mostrarOtrosRegistros,
  type FichaParaComparar,
} from './unificar'

function ficha(f: Partial<FichaParaComparar>): FichaParaComparar {
  return {
    nombre: '', apellido: '', dni: null, fecha_nacimiento: null, telefono: null, email: null,
    genero: null, nacionalidad: null, estado_civil: null, domicilio: null, ocupacion: null,
    contacto_emergencia_nombre: null, contacto_emergencia_telefono: null,
    modalidad_tratamiento: null, frecuencia_sesiones: null, honorarios: null, moneda_preferida: 'ARS',
    cobrar_inasistencias: null, notas: null, motivo_consulta: null,
    obra_social: null, os_nombre_libre: null, os_config_id: null,
    ...f,
  }
}

test('categorizarCampos: campo que difiere va a "difieren"', () => {
  const actual = ficha({ email: 'pedro@gmail.com' })
  const otra = ficha({ email: 'palmodovar@hotmail.com' })
  const r = categorizarCampos(actual, otra)
  assert.deepEqual(r.difieren, [{ key: 'email', label: 'Email', valorActual: 'pedro@gmail.com', valorOtra: 'palmodovar@hotmail.com' }])
  assert.equal(r.completanSolos.length, 0)
  // moneda_preferida nunca es null en la base real (default 'ARS') — en el
  // fixture de este test queda igual en las dos, así que es la única entrada
  // esperable en "iguales".
  assert.deepEqual(r.iguales, [{ key: 'moneda_preferida', label: 'Moneda', valor: 'ARS' }])
})

test('categorizarCampos: campo vacío de un lado se completa solo', () => {
  const actual = ficha({ domicilio: 'Av. Rivadavia 4520, CABA' })
  const otra = ficha({ domicilio: null })
  const r = categorizarCampos(actual, otra)
  assert.deepEqual(r.completanSolos, [{ key: 'domicilio', label: 'Domicilio', valor: 'Av. Rivadavia 4520, CABA', desde: 'actual' }])
})

test('categorizarCampos: campo vacío en la otra ficha se completa desde la otra cuando falta en la actual', () => {
  const actual = ficha({ telefono: null })
  const otra = ficha({ telefono: '1155234410' })
  const r = categorizarCampos(actual, otra)
  assert.deepEqual(r.completanSolos, [{ key: 'telefono', label: 'Teléfono', valor: '1155234410', desde: 'otra' }])
})

test('categorizarCampos: campo igual en ambas va a "iguales"', () => {
  const actual = ficha({ dni: '24518903' })
  const otra = ficha({ dni: '24.518.903' })
  const r = categorizarCampos(actual, otra)
  // dni se compara como texto trimeado, no normalizado por puntos — distinto formato = distinto valor
  assert.equal(r.difieren.length, 1)
})

test('categorizarCampos: mismo dni exacto va a "iguales"', () => {
  const actual = ficha({ dni: '24518903' })
  const otra = ficha({ dni: '24518903' })
  const r = categorizarCampos(actual, otra)
  assert.ok(r.iguales.some((c) => c.key === 'dni' && c.valor === '24518903'))
})

test('categorizarCampos: campo vacío en ambos lados se omite (no aparece en ningún grupo)', () => {
  const actual = ficha({ ocupacion: null })
  const otra = ficha({ ocupacion: '' })
  const r = categorizarCampos(actual, otra)
  assert.equal(r.difieren.some((c) => c.key === 'ocupacion'), false)
  assert.equal(r.completanSolos.some((c) => c.key === 'ocupacion'), false)
  assert.equal(r.iguales.some((c) => c.key === 'ocupacion'), false)
})

test('categorizarCampos: honorarios numérico distinto y cobrar_inasistencias booleano igual', () => {
  const actual = ficha({ honorarios: 15000, cobrar_inasistencias: true })
  const otra = ficha({ honorarios: 18000, cobrar_inasistencias: true })
  const r = categorizarCampos(actual, otra)
  assert.equal(r.difieren.some((c) => c.key === 'honorarios'), true)
  assert.equal(r.iguales.some((c) => c.key === 'cobrar_inasistencias'), true)
})

test('categorizarCampos: textos libres que ambos tienen y difieren se marcan para unir, no para elegir', () => {
  const actual = ficha({ notas: 'Viene bien.', motivo_consulta: 'Ansiedad' })
  const otra = ficha({ notas: 'Faltó dos veces.', motivo_consulta: 'Ansiedad' })
  const r = categorizarCampos(actual, otra)
  assert.deepEqual(r.textoLibreUnido.map((c) => c.key), ['notas'])
  assert.equal(r.difieren.some((c) => c.key === 'notas'), false)
})

test('resolverGrupoObraSocial: ambas vacías → null', () => {
  assert.equal(resolverGrupoObraSocial(ficha({}), ficha({})), null)
})

test('resolverGrupoObraSocial: una vacía se completa de la otra', () => {
  const r = resolverGrupoObraSocial(ficha({}), ficha({ obra_social: 'OSDE 210' }))
  assert.deepEqual(r, { estado: 'completa_otra', valorActual: null, valorOtra: 'OSDE 210' })
})

test('resolverGrupoObraSocial: mismo valor normalizado → igual', () => {
  const r = resolverGrupoObraSocial(ficha({ obra_social: 'OSDE 210' }), ficha({ obra_social: '  osde 210  ' }))
  assert.equal(r?.estado, 'igual')
})

test('resolverGrupoObraSocial: valores distintos no vacíos → difieren', () => {
  const r = resolverGrupoObraSocial(ficha({ obra_social: 'OSDE 210' }), ficha({ obra_social: 'Swiss Medical' }))
  assert.deepEqual(r, { estado: 'difieren', valorActual: 'OSDE 210', valorOtra: 'Swiss Medical' })
})

test('armarElecciones: ficha actual es la que queda — elegir "actual" es elegir "queda"', () => {
  const r = armarElecciones({ email: 'actual', telefono: 'otra' }, true)
  assert.deepEqual(r, { email: 'queda', telefono: 'absorbida' })
})

test('armarElecciones: otra ficha es la que queda — se invierte', () => {
  const r = armarElecciones({ email: 'actual', telefono: 'otra' }, false)
  assert.deepEqual(r, { email: 'absorbida', telefono: 'queda' })
})

test('pluralizar', () => {
  assert.equal(pluralizar(1, 'serie', 'series'), 'serie')
  assert.equal(pluralizar(2, 'serie', 'series'), 'series')
  assert.equal(pluralizar(0, 'serie', 'series'), 'series')
})

test('motivosYBloqueo: mismo DNI', () => {
  const actual = { nombre: 'Pedro', apellido: 'Almodóvar', dni: '24518903', telefono: null, email: null }
  const candidato = { nombre: 'Pedro', apellido: 'Almodovar', dni: '24.518.903', telefono: null, email: null }
  const { motivos, dniDistinto } = motivosYBloqueo(actual, candidato)
  assert.ok(motivos.includes('dni'))
  assert.equal(dniDistinto, false)
})

test('motivosYBloqueo: DNI distinto bloquea y no suma motivo "dni", pero puede matchear por otro lado', () => {
  const actual = { nombre: 'Pedro', apellido: 'Almodóvar', dni: '24518903', telefono: '1155234410', email: null }
  const candidato = { nombre: 'Pedro Jorge', apellido: 'Almodóvar', dni: '24518930', telefono: null, email: null }
  const { motivos, dniDistinto } = motivosYBloqueo(actual, candidato)
  assert.equal(dniDistinto, true)
  assert.ok(motivos.includes('nombre'))
  assert.equal(motivos.includes('dni'), false)
})

test('motivosYBloqueo: teléfono (últimos 8 dígitos) y email', () => {
  const actual = { nombre: 'Ana', apellido: 'Ruiz', dni: null, telefono: '011-4555-1234', email: 'ana@mail.com' }
  const candidato = { nombre: 'Ana María', apellido: 'Ruiz', dni: null, telefono: '4555-1234', email: 'ANA@mail.com' }
  const { motivos } = motivosYBloqueo(actual, candidato)
  assert.ok(motivos.includes('telefono'))
  assert.ok(motivos.includes('email'))
  assert.ok(motivos.includes('nombre'))
})

test('motivosYBloqueo: sin ningún punto en común → sin motivos, sin bloqueo', () => {
  const actual = { nombre: 'Pedro', apellido: 'Almodóvar', dni: '24518903', telefono: '1155234410', email: 'pedro@mail.com' }
  const candidato = { nombre: 'Lucía', apellido: 'Fernández', dni: '30111222', telefono: '2233445566', email: 'lucia@mail.com' }
  const { motivos, dniDistinto } = motivosYBloqueo(actual, candidato)
  assert.deepEqual(motivos, [])
  assert.equal(dniDistinto, true)
})

test('mapearErrorUnificar: traduce cada código conocido', () => {
  assert.equal(mapearErrorUnificar('fusion_dni_distinto').codigo, 'fusion_dni_distinto')
  assert.equal(mapearErrorUnificar('fusion_misma_ficha').codigo, 'fusion_misma_ficha')
  assert.equal(mapearErrorUnificar('fusion_ficha_no_encontrada').codigo, 'fusion_ficha_no_encontrada')
  assert.equal(mapearErrorUnificar('fusion_eleccion_invalida: email').codigo, 'fusion_eleccion_invalida')
})

test('mapearErrorUnificar: error desconocido no filtra el mensaje crudo del servidor', () => {
  const r = mapearErrorUnificar('connection timeout at 10.0.0.5:5432')
  assert.equal(r.codigo, 'desconocido')
  assert.equal(r.mensaje.includes('10.0.0.5'), false)
})

test('bucketizarResumen: distribuye las 4 tablas con nombre propio y suma el resto en "otros"', () => {
  const r = bucketizarResumen({
    turnos: 41, notas_clinicas: 33, cobros: 13, archivos_paciente: 4,
    turnos_recurrentes: 2, medicacion_paciente: 5,
  })
  assert.deepEqual(r, { turnos: 41, notasClinicas: 33, cobros: 13, archivos: 4, otros: 7 })
})

test('bucketizarResumen: sin ninguna tabla devuelve todo en cero', () => {
  assert.deepEqual(bucketizarResumen({}), { turnos: 0, notasClinicas: 0, cobros: 0, archivos: 0, otros: 0 })
})

const SIN_OTROS = { turnos: 0, notasClinicas: 0, cobros: 0, archivos: 0, otros: 0 }

test('totalOtrosRegistros: suma el campo "otros" de las dos fichas', () => {
  const queda = { ...SIN_OTROS, otros: 2 }
  const absorbida = { ...SIN_OTROS, otros: 5 }
  assert.equal(totalOtrosRegistros(queda, absorbida), 7)
})

test('mostrarOtrosRegistros: 0 en las dos fichas → oculta', () => {
  assert.equal(mostrarOtrosRegistros(SIN_OTROS, SIN_OTROS), false)
})

test('mostrarOtrosRegistros: alguna de las dos fichas con otros > 0 → visible', () => {
  const conOtros = { ...SIN_OTROS, otros: 3 }
  assert.equal(mostrarOtrosRegistros(SIN_OTROS, conOtros), true)
  assert.equal(mostrarOtrosRegistros(conOtros, SIN_OTROS), true)
})
