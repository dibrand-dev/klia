// Corre con: npx tsx --test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildGCalUrl } from './google-calendar-link'

test('convierte un turno en hora argentina (ART, UTC-3) al UTC correcto en el parámetro dates', () => {
  // 9 de diciembre de 2026, 15:00 ART -> 18:00 UTC. Simula lo que hace el
  // flujo del mail: turno.fecha_hora ya es un timestamp UTC absoluto
  // (columna timestamptz), nunca una hora local reconstruida a mano.
  const inicio = new Date('2026-12-09T18:00:00.000Z')
  const fin = new Date(inicio.getTime() + 50 * 60000)

  const url = buildGCalUrl({
    title: 'Sesión con Ana Pérez',
    start: inicio.toISOString(),
    end: fin.toISOString(),
    details: 'Presencial',
  })

  const parsed = new URL(url)
  assert.equal(parsed.origin + parsed.pathname, 'https://calendar.google.com/calendar/render')
  assert.equal(parsed.searchParams.get('action'), 'TEMPLATE')
  assert.equal(parsed.searchParams.get('dates'), '20261209T180000Z/20261209T185000Z')
  assert.equal(parsed.searchParams.get('text'), 'Sesión con Ana Pérez')
  assert.equal(parsed.searchParams.get('details'), 'Presencial')
  assert.equal(parsed.searchParams.has('location'), false)
})

test('medianoche ART cruza al día siguiente en UTC (horario límite, sin corrimiento manual)', () => {
  // 23:30 ART del 9/12 -> 02:30 UTC del 10/12.
  const inicio = new Date('2026-12-10T02:30:00.000Z')
  const fin = new Date(inicio.getTime() + 60 * 60000)

  const url = buildGCalUrl({
    title: 'Entrevista inicial con Juan Gómez',
    start: inicio.toISOString(),
    end: fin.toISOString(),
    details: 'Videollamada',
  })

  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get('dates'), '20261210T023000Z/20261210T033000Z')
})

test('agrega location solo cuando se pasa (sede presencial)', () => {
  const url = buildGCalUrl({
    title: 'Sesión con Ana Pérez',
    start: '2026-12-09T18:00:00.000Z',
    end: '2026-12-09T18:50:00.000Z',
    details: 'Presencial',
    location: 'Av. Corrientes 1234, CABA',
  })

  assert.equal(new URL(url).searchParams.get('location'), 'Av. Corrientes 1234, CABA')
})

test('agrega location con el link de Meet para videollamada', () => {
  const url = buildGCalUrl({
    title: 'Sesión con Ana Pérez',
    start: '2026-12-09T18:00:00.000Z',
    end: '2026-12-09T18:50:00.000Z',
    details: 'Videollamada. Unite acá: https://meet.google.com/abc-defg-hij',
    location: 'https://meet.google.com/abc-defg-hij',
  })

  assert.equal(new URL(url).searchParams.get('location'), 'https://meet.google.com/abc-defg-hij')
})
