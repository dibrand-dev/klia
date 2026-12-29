// Corre con: npx tsx --test src/lib/suscripcion/reconciliar-preapproval.test.ts
// Regla de "no adivinar" cuando PreApproval.create no tuvo respuesta de MP
// (timeout/red) y se busca por external_reference (id del usuario, no único
// por intento) para ver si el cobro se concretó igual del otro lado.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seleccionarPreapprovalUnivoca, type PreapprovalSearchResult } from './reconciliar-preapproval'

const AHORA = new Date('2026-12-29T12:00:00Z').getTime()
const HACE_1_MIN = new Date('2026-12-29T11:59:00Z').toISOString()
const HACE_10_MIN = new Date('2026-12-29T11:50:00Z').toISOString()
const USER_ID = 'user-123'

test('un solo resultado authorized, mismo monto, mismo external_reference, reciente → lo devuelve', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'authorized', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.deepEqual(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), { id: 'pa-1', status: 'authorized' })
})

test('sin resultados → null (no se puede confirmar)', () => {
  assert.equal(seleccionarPreapprovalUnivoca([], 28000, USER_ID, AHORA), null)
})

test('status distinto de authorized → no cuenta como candidato', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'pending', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.equal(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), null)
})

test('monto distinto → no cuenta como candidato (otra suscripción, no esta)', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'authorized', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 15000 } },
  ]
  assert.equal(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), null)
})

test('external_reference distinto → no cuenta como candidato (no es de este usuario)', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'authorized', date_created: HACE_1_MIN, external_reference: 'otro-user', auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.equal(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), null)
})

test('sin external_reference → no cuenta como candidato', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'authorized', date_created: HACE_1_MIN, auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.equal(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), null)
})

test('fuera de la ventana de tiempo → no cuenta (suscripción vieja con el mismo monto)', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'authorized', date_created: HACE_10_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.equal(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA, 5 * 60 * 1000), null)
})

test('dos candidatos ambiguos (mismo monto, ambos recientes) → null, nunca adivina', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-1', status: 'authorized', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
    { id: 'pa-2', status: 'authorized', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.equal(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), null)
})

test('varios resultados mezclados, uno solo matchea todo → lo devuelve, ignora al resto', () => {
  const results: PreapprovalSearchResult[] = [
    { id: 'pa-vieja', status: 'cancelled', date_created: HACE_10_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
    { id: 'pa-otro-monto', status: 'authorized', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 15000 } },
    { id: 'pa-otro-user', status: 'authorized', date_created: HACE_1_MIN, external_reference: 'otro-user', auto_recurring: { transaction_amount: 28000 } },
    { id: 'pa-buena', status: 'authorized', date_created: HACE_1_MIN, external_reference: USER_ID, auto_recurring: { transaction_amount: 28000 } },
  ]
  assert.deepEqual(seleccionarPreapprovalUnivoca(results, 28000, USER_ID, AHORA), { id: 'pa-buena', status: 'authorized' })
})
