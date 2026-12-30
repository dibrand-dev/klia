// Corre con: npx tsx --test src/lib/auth/trial-inicial.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { debeIniciarTrial } from './trial-inicial'

const cuenta = (estado_cuenta: string | null, plan: string | null = 'premium', trial_fin: string | null = null) =>
  ({ estado_cuenta, plan, trial_fin })

test('sin trial_fin, una cuenta que ya tuvo otro estado no recibe trial', () => {
  for (const estado of ['cancelada', 'bloqueada', 'activa', 'bonificada', 'eliminada']) {
    assert.equal(debeIniciarTrial(cuenta(estado)), false, estado)
  }
  assert.equal(debeIniciarTrial(cuenta('trial', 'bonificado')), false)
})

test('cuenta nueva sin trial cargado: lo inicia', () => {
  assert.equal(debeIniciarTrial(cuenta('trial')), true)
  assert.equal(debeIniciarTrial(cuenta(null, null)), true)
  assert.equal(debeIniciarTrial(null), true)
})

test('con trial_fin nunca se reinicia, ni vencido', () => {
  assert.equal(debeIniciarTrial(cuenta('trial', 'premium', '2020-01-01T00:00:00Z')), false)
})
