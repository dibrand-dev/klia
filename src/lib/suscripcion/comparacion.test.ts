// Corre con: npx tsx --test src/lib/suscripcion/comparacion.test.ts
// Dataset mínimo pero fiel a los valores reales de modulos_config (ver
// CLAUDE.md) para verificar que el algoritmo de diff reproduce exactamente
// las listas del diseño para Esencial/Profesional/Premium.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modulosNuevosPlan, limiteTexto, type ModuloConLimite } from './comparacion'

const modulos: ModuloConLimite[] = [
  {
    modulo_id: 'agenda',
    nombre: 'Agenda',
    planes: ['esencial', 'profesional', 'premium', 'bonificado'],
    limite_por_plan: null,
  },
  {
    modulo_id: 'cobros',
    nombre: 'Cobros',
    planes: ['profesional', 'premium', 'bonificado'],
    limite_por_plan: null,
  },
  {
    modulo_id: 'colaboradoras',
    nombre: 'Asistentes',
    planes: ['premium', 'bonificado'],
    limite_por_plan: null,
  },
  {
    modulo_id: 'sedes',
    nombre: 'Sedes',
    planes: ['esencial', 'profesional', 'premium', 'bonificado'],
    limite_por_plan: {
      esencial: '1 Sede',
      profesional: '3 Sedes',
      premium: 'Sedes Ilimitadas',
      bonificado: 'Sedes Ilimitadas',
    },
  },
  {
    modulo_id: 'whatsapp',
    nombre: 'Recordatorios WhatsApp',
    planes: ['esencial', 'profesional', 'premium', 'bonificado'],
    limite_por_plan: {
      esencial: '30 recordatorios WhatsApp/mes',
      profesional: '100 recordatorios WhatsApp/mes',
      premium: '150 recordatorios WhatsApp/mes',
      bonificado: '150 recordatorios WhatsApp/mes',
    },
  },
]

test('limiteTexto — formatea el límite crudo del plan, o null si no tiene', () => {
  assert.equal(limiteTexto(modulos[3], 'esencial'), '1 sede')
  assert.equal(limiteTexto(modulos[3], 'profesional'), '3 sedes')
  assert.equal(limiteTexto(modulos[0], 'esencial'), null)
})

test('modulosNuevosPlan — Esencial (sin plan anterior): todo lo que incluye es "nuevo"', () => {
  const items = modulosNuevosPlan(modulos, 'esencial', null)
  const ids = items.map((i) => i.modulo.modulo_id)
  assert.deepEqual(ids, ['agenda', 'sedes', 'whatsapp'])
  assert.equal(items.find((i) => i.modulo.modulo_id === 'sedes')?.limite, '1 sede')
  assert.equal(items.find((i) => i.modulo.modulo_id === 'whatsapp')?.limite, '30 por mes')
})

test('modulosNuevosPlan — Profesional vs Esencial: nuevo (cobros) + límites que subieron (sedes, whatsapp), agenda no entra', () => {
  const items = modulosNuevosPlan(modulos, 'profesional', 'esencial')
  const ids = items.map((i) => i.modulo.modulo_id)
  assert.deepEqual(ids, ['cobros', 'sedes', 'whatsapp'])
  assert.equal(items.find((i) => i.modulo.modulo_id === 'sedes')?.limite, '3 sedes')
  assert.equal(items.find((i) => i.modulo.modulo_id === 'whatsapp')?.limite, '100 por mes')
})

test('modulosNuevosPlan — Premium vs Profesional: nuevo (colaboradoras) + límites que subieron, cobros no entra (mismo límite: ninguno)', () => {
  const items = modulosNuevosPlan(modulos, 'premium', 'profesional')
  const ids = items.map((i) => i.modulo.modulo_id)
  assert.deepEqual(ids, ['colaboradoras', 'sedes', 'whatsapp'])
  assert.equal(items.find((i) => i.modulo.modulo_id === 'sedes')?.limite, 'Ilimitadas')
  assert.equal(items.find((i) => i.modulo.modulo_id === 'whatsapp')?.limite, '150 por mes')
})
