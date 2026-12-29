// Corre con: npx tsx --test src/lib/suscripcion/limites.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatearLimite } from './limites'

test('formatearLimite — "1 Sede" → "1 sede" (singular)', () => {
  assert.equal(formatearLimite('1 Sede'), '1 sede')
})

test('formatearLimite — "3 Sedes" → "3 sedes" (plural)', () => {
  assert.equal(formatearLimite('3 Sedes'), '3 sedes')
})

test('formatearLimite — "Sedes Ilimitadas" → "Ilimitadas"', () => {
  assert.equal(formatearLimite('Sedes Ilimitadas'), 'Ilimitadas')
})

test('formatearLimite — "30 recordatorios WhatsApp/mes" → "30 por mes"', () => {
  assert.equal(formatearLimite('30 recordatorios WhatsApp/mes'), '30 por mes')
})

test('formatearLimite — "150 recordatorios WhatsApp/mes" → "150 por mes"', () => {
  assert.equal(formatearLimite('150 recordatorios WhatsApp/mes'), '150 por mes')
})

test('formatearLimite — texto no reconocido se devuelve tal cual (nunca inventa formato)', () => {
  assert.equal(formatearLimite('Algo nuevo que todavía no mapeamos'), 'Algo nuevo que todavía no mapeamos')
})
