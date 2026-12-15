// Corre con: npx tsx --test src/lib/osde/slots-generator.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveSlot } from './slots-generator'

test('claveSlot normaliza un string con offset (formato PostgREST) igual que un Date', () => {
  const desdePostgrest = claveSlot('sede-1', '2026-12-15T12:00:00+00:00')
  const desdeDate = claveSlot('sede-1', new Date('2026-12-15T12:00:00.000Z'))
  assert.equal(desdePostgrest, desdeDate)
})

test('claveSlot normaliza el formato crudo de Postgres (espacio, sin milisegundos, "+00")', () => {
  const desdePostgres = claveSlot('sede-1', '2026-12-15 12:00:00+00')
  const desdeDate = claveSlot('sede-1', new Date('2026-12-15T12:00:00.000Z'))
  assert.equal(desdePostgres, desdeDate)
})

test('claveSlot distingue sedes distintas en el mismo instante', () => {
  const sedeA = claveSlot('sede-a', '2026-12-15T12:00:00+00:00')
  const sedeB = claveSlot('sede-b', '2026-12-15T12:00:00+00:00')
  assert.notEqual(sedeA, sedeB)
})

test('claveSlot distingue instantes distintos en la misma sede', () => {
  const inicio1 = claveSlot('sede-1', '2026-12-15T12:00:00+00:00')
  const inicio2 = claveSlot('sede-1', '2026-12-15T12:30:00+00:00')
  assert.notEqual(inicio1, inicio2)
})
