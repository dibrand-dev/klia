// Corre con: npx tsx --test src/lib/suscripcion/acceso.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accesoVencido, decidirAcceso, fechaMasLejana, formatFechaAcceso } from './acceso'

const base = { moraDesde: null, finSuscripcion: null, finPerfil: null }
const ahora = new Date('2027-01-15T15:00:00Z')
const FUTURA = '2027-01-29T12:34:00Z'
const AYER = '2027-01-14T15:00:00Z'

test('el día del vencimiento se usa entero: corta a las 00:00 ART del siguiente', () => {
  const fin = '2027-01-29T12:34:00Z'
  assert.equal(accesoVencido(fin, new Date('2027-01-30T02:59:59Z')), false) // 23:59:59 ART del 29
  assert.equal(accesoVencido(fin, new Date('2027-01-30T03:00:00Z')), true) // 00:00 ART del 30
})

test('la fecha que se muestra es la del día argentino, no la de UTC', () => {
  assert.equal(formatFechaAcceso('2027-01-30T01:30:00Z'), '29 de enero de 2027')
})

test('fechaMasLejana ignora nulos y compara instantes, no texto', () => {
  assert.equal(fechaMasLejana(null, undefined), null)
  assert.equal(fechaMasLejana(null, AYER, FUTURA), FUTURA)
  assert.equal(fechaMasLejana('2027-01-29T23:00:00-03:00', '2027-01-30T01:00:00Z'), '2027-01-29T23:00:00-03:00')
})

test('vencimiento futuro: mantiene', () => {
  assert.deepEqual(decidirAcceso({ ...base, finSuscripcion: FUTURA, ahora }), { accion: 'mantener', hasta: FUTURA })
})

test('mora: corta aunque haya fechas futuras', () => {
  assert.deepEqual(decidirAcceso({ moraDesde: AYER, finSuscripcion: FUTURA, finPerfil: FUTURA, ahora }), { accion: 'cortar' })
})

test('perfil con fecha más lejana (cargada desde OPS): se respeta', () => {
  assert.deepEqual(decidirAcceso({ ...base, finSuscripcion: AYER, finPerfil: FUTURA, ahora }), { accion: 'mantener', hasta: FUTURA })
})

test('sin consultar a MP, vencida corta y sin fecha queda sin_fecha', () => {
  assert.deepEqual(decidirAcceso({ ...base, finSuscripcion: AYER, ahora }), { accion: 'cortar' })
  assert.deepEqual(decidirAcceso({ ...base, ahora }), { accion: 'sin_fecha' })
})

test('MP informa una fecha posterior: la usa', () => {
  assert.deepEqual(decidirAcceso({ ...base, finSuscripcion: AYER, mp: { ok: true, fecha: FUTURA }, ahora }), { accion: 'mantener', hasta: FUTURA })
})

test('vencida y MP no responde: 3 días desde esa fecha, y después corta', () => {
  const params = { ...base, finSuscripcion: AYER, mp: { ok: false as const } }
  assert.deepEqual(decidirAcceso({ ...params, ahora }), { accion: 'gracia', hasta: '2027-01-17T15:00:00.000Z', base: AYER })
  assert.equal(decidirAcceso({ ...params, ahora: new Date('2027-01-18T02:59:00Z') }).accion, 'gracia')
  assert.equal(decidirAcceso({ ...params, ahora: new Date('2027-01-18T03:00:00Z') }).accion, 'cortar')
})

test('la gracia no se renueva sobre una fecha ya extendida', () => {
  const r = decidirAcceso({ ...base, finSuscripcion: '2027-01-11T15:00:00Z', finPerfil: AYER, mp: { ok: false }, ahora })
  assert.deepEqual(r, { accion: 'cortar' })
})
