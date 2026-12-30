// Corre con: npx tsx --test src/lib/suscripcion/cancelacion.test.ts
// db, Mercado Pago y email van inyectados — sin tocar servicios reales.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aplicarCancelacion, cortarSiVencio, cortarVencidas, prepararCancelacion, type PerfilAcceso } from './cancelacion'
import { formatFechaAcceso, type RespuestaMP } from './acceso'
import { evaluarMora } from './mora'

type Row = Record<string, unknown>
type Db = Parameters<typeof prepararCancelacion>[0]

function crearDbFake(tablas: Record<string, Row[]>): Db {
  const from = (tabla: string) => {
    let filas = tablas[tabla] ?? []
    let patch: Row | null = null
    const ejecutar = () => {
      if (patch) for (const f of filas) Object.assign(f, patch)
      return filas.map((f) => ({ ...f }))
    }
    const filtrar = (fn: (r: Row) => boolean) => {
      filas = filas.filter(fn)
      return api
    }
    const api = {
      select: () => api,
      update: (p: Row) => { patch = p; return api },
      eq: (c: string, v: unknown) => filtrar((r) => r[c] === v),
      neq: (c: string, v: unknown) => filtrar((r) => r[c] !== v),
      in: (c: string, vs: unknown[]) => filtrar((r) => vs.includes(r[c])),
      order: (c: string) => { filas = [...filas].sort((a, b) => String(b[c]).localeCompare(String(a[c]))); return api },
      limit: (n: number) => { filas = filas.slice(0, n); return api },
      maybeSingle: async () => ({ data: ejecutar()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => void) => ok({ data: ejecutar(), error: null }),
    }
    return api
  }
  return { from } as unknown as Db
}

const dias = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString()

function escenario(sub: Row = {}, perfil: Row = {}, otras: Row[] = []) {
  const s: Row = { id: 's1', terapeuta_id: 't1', estado: 'authorized', mp_preapproval_id: 'mp1', suscripcion_inicio: dias(-20), suscripcion_fin: dias(10), mora_desde: null, created_at: '2026-02-01', ...sub }
  const p: Row = { id: 't1', nombre: 'Ana', email: 'ana@example.com', estado_cuenta: 'activa', plan: 'profesional', suscripcion_fin: null, ...perfil }
  const db = crearDbFake({ suscripciones: [s, ...otras], profiles: [p] })
  const emails: Array<{ destinatario: string; htmlContent: string }> = []
  const deps = { enviarEmail: (async (e: (typeof emails)[number]) => { emails.push(e); return { messageId: null } }) as never }
  let consultas = 0
  const mp = (r: RespuestaMP) => async () => { consultas++; return r }
  const cancelar = async (r: RespuestaMP = { ok: false }) => {
    const plan = await prepararCancelacion(db, 's1', mp(r))
    assert.ok(plan)
    return aplicarCancelacion(db, plan, deps)
  }
  return { s, p: p as Row & PerfilAcceso, db, emails, deps, mp, cancelar, consultas: () => consultas }
}

test('cancelar con vencimiento futuro: sigue activa, sin consultar a MP, y el email dice la fecha', async () => {
  const e = escenario()
  const { accesoHasta } = await e.cancelar()
  assert.equal(e.s.estado, 'cancelled')
  assert.equal(e.p.estado_cuenta, 'activa')
  assert.equal(accesoHasta, e.s.suscripcion_fin)
  assert.equal(e.consultas(), 0)
  assert.equal(e.emails.length, 1)
  assert.ok(e.emails[0].htmlContent.includes(formatFechaAcceso(accesoHasta!)))
})

test('app y webhook por la misma cancelación: un solo email', async () => {
  const e = escenario()
  await e.cancelar()
  await e.cancelar({ ok: true, fecha: dias(10) })
  assert.equal(e.emails.length, 1)
  assert.equal(e.p.estado_cuenta, 'activa')
})

test('cancelar en mora: corta en el acto y el email no promete acceso', async () => {
  const e = escenario({ mora_desde: dias(-1) }, { suscripcion_fin: dias(20) })
  const { accesoHasta } = await e.cancelar()
  assert.equal(e.p.estado_cuenta, 'cancelada')
  assert.equal(accesoHasta, null)
  assert.ok(!e.emails[0].htmlContent.includes('Vas a poder seguir usando'))
})

test('sin suscripcion_fin: toma la fecha de MP y la guarda, aunque el perfil tenga otra', async () => {
  const fecha = dias(30)
  const e = escenario({ suscripcion_fin: null }, { suscripcion_fin: dias(5) })
  const { accesoHasta } = await e.cancelar({ ok: true, fecha })
  assert.equal(accesoHasta, fecha)
  assert.equal(e.s.suscripcion_fin, fecha)
})

test('sin ninguna fecha: mantiene el acceso y avisa a hola@klia.com.ar', async () => {
  const e = escenario({ suscripcion_fin: null })
  await e.cancelar()
  assert.equal(e.s.estado, 'cancelled')
  assert.equal(e.p.estado_cuenta, 'activa')
  assert.deepEqual(e.emails.map((m) => m.destinatario), ['hola@klia.com.ar', 'ana@example.com'])
})

test('otra suscripción authorized (cambio de plan), bonificada o eliminada: no se toca la cuenta', async () => {
  const otra = escenario({ suscripcion_fin: dias(-5) }, {}, [{ id: 's2', terapeuta_id: 't1', estado: 'authorized' }])
  await otra.cancelar()
  assert.equal(otra.p.estado_cuenta, 'activa')
  assert.equal(otra.emails.length, 0)

  const bonificada = escenario({ suscripcion_fin: dias(-5) }, { plan: 'bonificado' })
  await bonificada.cancelar()
  assert.equal(bonificada.p.estado_cuenta, 'activa')

  const eliminada = escenario({}, { estado_cuenta: 'eliminada' })
  await eliminada.cancelar()
  assert.equal(eliminada.p.estado_cuenta, 'eliminada')
  assert.equal(eliminada.emails.length, 0)
})

test('cancelar con la cuenta bloqueada: pasa a cancelada, no recupera acceso', async () => {
  const e = escenario({}, { estado_cuenta: 'bloqueada' })
  await e.cancelar()
  assert.equal(e.p.estado_cuenta, 'cancelada')
})

test('layout: corta la vencida y respeta la vigente, sin MP', async () => {
  const vencida = escenario({ estado: 'cancelled', suscripcion_fin: dias(-2) })
  assert.equal(await cortarSiVencio(vencida.db, vencida.p), true)
  assert.equal(vencida.p.estado_cuenta, 'cancelada')

  const vigente = escenario({ estado: 'cancelled' })
  assert.equal(await cortarSiVencio(vigente.db, vigente.p), false)
  assert.equal(vigente.p.estado_cuenta, 'activa')
})

test('layout: fecha futura cargada desde OPS mantiene, salvo mora', async () => {
  const ops = escenario({ estado: 'cancelled', suscripcion_fin: dias(-40) }, { suscripcion_fin: dias(15) })
  assert.equal(await cortarSiVencio(ops.db, ops.p), false)

  const mora = escenario({ estado: 'cancelled', mora_desde: dias(-40) }, { suscripcion_fin: dias(15) })
  assert.equal(await cortarSiVencio(mora.db, mora.p), true)
})

test('no toca bonificadas, gratis, manuales sin suscripción ni con otra authorized', async () => {
  for (const plan of ['bonificado', 'gratis']) {
    const e = escenario({ estado: 'cancelled', suscripcion_fin: dias(-9) }, { plan })
    assert.equal(await cortarSiVencio(e.db, e.p), false)
  }
  const manual = escenario({ terapeuta_id: 'otro', estado: 'cancelled' }, { suscripcion_fin: dias(-9) })
  assert.equal(await cortarSiVencio(manual.db, manual.p), false)
  const conOtra = escenario({ estado: 'cancelled', suscripcion_fin: dias(-9) }, {}, [{ id: 's2', terapeuta_id: 't1', estado: 'authorized', created_at: '2026-01-01' }])
  assert.equal(await cortarSiVencio(conOtra.db, conOtra.p), false)
})

test('un error de lectura no corta a nadie', async () => {
  const e = escenario({ estado: 'cancelled', suscripcion_fin: dias(-9) })
  const roto = { from: () => { throw new Error('base caída') } } as unknown as Db
  assert.equal(await cortarSiVencio(roto, e.p), false)
  assert.equal(e.p.estado_cuenta, 'activa')
})

test('cron con MP caído: gracia guardada que el layout respeta, y no se renueva', async () => {
  const e = escenario({ estado: 'cancelled', suscripcion_fin: dias(-1) })
  assert.equal(await cortarVencidas(e.db, e.mp({ ok: false }), e.deps), 0)
  assert.equal(e.p.estado_cuenta, 'activa')
  assert.equal(e.p.suscripcion_fin, new Date(new Date(e.s.suscripcion_fin as string).getTime() + 3 * 86400000).toISOString())
  assert.equal(await cortarSiVencio(e.db, e.p), false)

  e.s.suscripcion_fin = dias(-5)
  e.p.suscripcion_fin = dias(-2)
  assert.equal(await cortarVencidas(e.db, e.mp({ ok: false }), e.deps), 1)
  assert.equal(e.p.estado_cuenta, 'cancelada')
})

test('cron con MP respondiendo: corta la vencida', async () => {
  const e = escenario({ estado: 'cancelled', suscripcion_fin: dias(-2) })
  assert.equal(await cortarVencidas(e.db, e.mp({ ok: true, fecha: dias(-2) }), e.deps), 1)
})

test('un cobro anulado después de cancelar no marca mora', async () => {
  const s: Row = { id: 's1', terapeuta_id: 't1', estado: 'cancelled', mora_desde: null }
  const db = crearDbFake({ suscripciones: [s], pagos_suscripcion: [{ suscripcion_id: 's1', estado: 'cancelled', fecha_pago: dias(-1) }] })
  await evaluarMora(db, 's1')
  assert.equal(s.mora_desde, null)
})
