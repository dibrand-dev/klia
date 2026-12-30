// Corre con: npx tsx --test src/lib/telefono.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizarTelefonoAR, telefonoValido } from './telefono'
import { normalizarTelefonoAR as desdeWhatsapp } from './whatsapp'

test('normalizarTelefonoAR: incompletos dan null', () => {
  assert.equal(normalizarTelefonoAR('123'), null)
  assert.equal(normalizarTelefonoAR('1234'), null)
})

test('normalizarTelefonoAR: mismo número escrito de distintas formas', () => {
  for (const t of ['11 1234-5678', '9 11 1234-5678', '011 15 1234-5678', '+54 9 11 1234-5678']) {
    assert.equal(normalizarTelefonoAR(t), '5491112345678', t)
  }
})

test('whatsapp.ts reexporta la misma función', () => {
  assert.equal(desdeWhatsapp, normalizarTelefonoAR)
})

test('telefonoValido: opcional, pero si tiene contenido debe estar completo', () => {
  for (const t of [undefined, null, '', '   ', '11 1234-5678', '011 15 1234-5678']) assert.equal(telefonoValido(t), true, String(t))
  for (const t of ['123', '1234', 'abc', '-', 1112345678, {}]) assert.equal(telefonoValido(t), false, String(t))
})
