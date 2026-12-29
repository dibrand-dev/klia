import { requireAdminUser } from '@/lib/ops/auth'
import { serviceClient } from '@/lib/supabase/service'
import { format, startOfMonth } from 'date-fns'
import { es } from 'date-fns/locale'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'

export const metadata = { title: 'Facturación — Klia Ops' }

const PLAN_LABELS: Record<string, string> = {
  esencial: 'Esencial',
  profesional: 'Profesional',
  premium: 'Premium',
}

function formatMonto(monto: number): string {
  return `$${monto.toLocaleString('es-AR')}`
}

function formatFechaCorta(iso: string): string {
  return format(toZonedTime(new Date(iso), ARGENTINA_TZ), 'd MMM yyyy', { locale: es })
}

type PerfilBasico = { nombre: string; apellido: string; email: string }
type PerfilFacturacion = PerfilBasico & { cuit: string | null; condicion_iva: string | null; razon_social: string | null }

function MetricCard({
  label,
  value,
  sub,
  icon,
  color = 'text-primary',
}: {
  label: string
  value: string | number
  sub?: string
  icon: string
  color?: string
}) {
  return (
    <div className="bg-white rounded-2xl p-6 border border-outline-variant/20 shadow-sm">
      <div className="flex items-center gap-3 mb-4">
        <span className={`material-symbols-outlined text-2xl ${color}`}>{icon}</span>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">{label}</p>
      </div>
      <p className="text-3xl font-bold text-on-surface">{value}</p>
      {sub && <p className="text-xs text-on-surface-variant mt-1">{sub}</p>}
    </div>
  )
}

function Seccion({ label, children, vacio }: { label: string; children: React.ReactNode; vacio: boolean }) {
  return (
    <div className="bg-white rounded-2xl border border-outline-variant/20 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-outline-variant/10">
        <h2 className="text-sm font-bold text-on-surface">{label}</h2>
      </div>
      {vacio ? (
        <div className="px-6 py-14 text-center text-on-surface-variant">
          <span className="material-symbols-outlined text-4xl opacity-20 mb-3 block">payments</span>
          <p className="text-sm">Sin datos para mostrar.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">{children}</div>
      )}
    </div>
  )
}

export default async function FacturacionPage() {
  await requireAdminUser()
  const db = serviceClient()

  // Mes calendario actual en hora Argentina, no en UTC — mismo criterio que
  // el dashboard de OPS.
  const ahoraAR = toZonedTime(new Date(), ARGENTINA_TZ)
  const inicioMes = fromZonedTime(startOfMonth(ahoraAR), ARGENTINA_TZ).toISOString()
  const ahoraISO = new Date().toISOString()

  const [
    { data: pagosDelMes },
    { count: pendientesDePago },
    { count: debitosRechazados },
    { data: prestadoresQuePagaron },
    { data: proximosVencimientos },
    { data: pagosRechazados },
    { data: suscripcionesPausadas },
  ] = await Promise.all([
    db
      .from('pagos_suscripcion')
      .select('monto_bruto, monto_neto, profiles!inner(es_cuenta_prueba)')
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .gte('fecha_pago', inicioMes),
    db
      .from('suscripciones')
      .select('*, profiles!inner(es_cuenta_prueba)', { count: 'exact', head: true })
      .eq('estado', 'pending')
      .eq('profiles.es_cuenta_prueba', false),
    db
      .from('suscripciones')
      .select('*, profiles!inner(es_cuenta_prueba)', { count: 'exact', head: true })
      .eq('estado', 'paused')
      .eq('profiles.es_cuenta_prueba', false)
      .gte('updated_at', inicioMes),
    db
      .from('pagos_suscripcion')
      .select('id, plan, monto_bruto, monto_neto, fecha_pago, profiles!inner(nombre, apellido, email, cuit, condicion_iva, razon_social, es_cuenta_prueba)')
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .gte('fecha_pago', inicioMes)
      .order('fecha_pago', { ascending: false }),
    db
      .from('suscripciones')
      .select('id, plan, monto, suscripcion_fin, profiles!inner(nombre, apellido, email, es_cuenta_prueba)')
      .eq('estado', 'authorized')
      .eq('profiles.es_cuenta_prueba', false)
      .gt('suscripcion_fin', ahoraISO)
      .order('suscripcion_fin', { ascending: true })
      .limit(50),
    db
      .from('pagos_suscripcion')
      .select('id, plan, monto_bruto, fecha_pago, profiles!inner(nombre, apellido, email, es_cuenta_prueba)')
      .in('estado', ['rejected', 'cancelled'])
      .eq('profiles.es_cuenta_prueba', false)
      .order('fecha_pago', { ascending: false })
      .limit(50),
    db
      .from('suscripciones')
      .select('id, plan, monto, updated_at, profiles!inner(nombre, apellido, email, es_cuenta_prueba)')
      .eq('estado', 'paused')
      .eq('profiles.es_cuenta_prueba', false)
      .order('updated_at', { ascending: false })
      .limit(50),
  ])

  const ingresosMesBruto = (pagosDelMes ?? []).reduce((acc, p) => acc + Number(p.monto_bruto ?? 0), 0)
  const ingresosMesNeto = (pagosDelMes ?? []).reduce((acc, p) => acc + Number(p.monto_neto ?? p.monto_bruto ?? 0), 0)

  type FilaPrestadorPago = { id: string; plan: string | null; monto_bruto: number; monto_neto: number | null; fecha_pago: string; profiles: PerfilFacturacion }
  const filasPrestadores = (prestadoresQuePagaron ?? []) as unknown as FilaPrestadorPago[]

  type FilaVencimiento = { id: string; plan: string | null; monto: number; suscripcion_fin: string; profiles: PerfilBasico }
  const filasVencimientos = (proximosVencimientos ?? []) as unknown as FilaVencimiento[]

  // Pagos fallidos: dos fuentes distintas (pagos rechazados/cancelados, y
  // suscripciones pausadas) fusionadas en una sola lista ordenada por
  // fecha — "Pagos fallidos" es una sola sección en el diseño actual, no dos.
  type FilaFallo = { id: string; tipo: 'Pago rechazado' | 'Suscripción pausada'; plan: string | null; monto: number; fecha: string; profiles: PerfilBasico }
  const fallosPagos = ((pagosRechazados ?? []) as unknown as Array<{ id: string; plan: string | null; monto_bruto: number; fecha_pago: string; profiles: PerfilBasico }>).map(
    (p): FilaFallo => ({ id: `pago-${p.id}`, tipo: 'Pago rechazado', plan: p.plan, monto: p.monto_bruto, fecha: p.fecha_pago, profiles: p.profiles }),
  )
  const fallosSuscripciones = ((suscripcionesPausadas ?? []) as unknown as Array<{ id: string; plan: string | null; monto: number; updated_at: string; profiles: PerfilBasico }>).map(
    (s): FilaFallo => ({ id: `sus-${s.id}`, tipo: 'Suscripción pausada', plan: s.plan, monto: s.monto, fecha: s.updated_at, profiles: s.profiles }),
  )
  const filasFallos = [...fallosPagos, ...fallosSuscripciones].sort((a, b) => b.fecha.localeCompare(a.fecha))

  return (
    <div className="px-6 md:px-8 pt-8 pb-20 max-w-[1200px]">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-on-surface tracking-tight">Facturación</h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Ingresos, suscripciones y estado de pagos.
        </p>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <MetricCard
          label="Ingresos del mes"
          value={ingresosMesBruto > 0 ? formatMonto(ingresosMesBruto) : '—'}
          sub={ingresosMesBruto > 0 ? `Neto: ${formatMonto(ingresosMesNeto)}` : 'Sin cobros este mes'}
          icon="trending_up"
          color="text-green-600"
        />
        <MetricCard
          label="Pendientes de pago"
          value={pendientesDePago ?? 0}
          sub="Suscripciones sin confirmar"
          icon="pending"
          color="text-amber-500"
        />
        <MetricCard
          label="Débitos rechazados"
          value={debitosRechazados ?? 0}
          sub="Pausadas este mes"
          icon="money_off"
          color="text-error"
        />
      </div>

      {/* Tablas de detalle */}
      <div className="space-y-6">
        <Seccion label="Prestadores que pagaron este mes" vacio={filasPrestadores.length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/10">
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Prestador</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Plan</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Fecha</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Bruto</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Neto</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Razón social</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">CUIT</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Cond. IVA</th>
              </tr>
            </thead>
            <tbody>
              {filasPrestadores.map((f) => (
                <tr key={f.id} className="border-b border-outline-variant/5 hover:bg-surface-container-lowest transition-colors">
                  <td className="px-6 py-3">
                    <p className="font-medium text-on-surface">{f.profiles.nombre} {f.profiles.apellido}</p>
                    <p className="text-xs text-on-surface-variant">{f.profiles.email}</p>
                  </td>
                  <td className="px-6 py-3 text-on-surface-variant">{PLAN_LABELS[f.plan ?? ''] ?? f.plan ?? '—'}</td>
                  <td className="px-6 py-3 text-on-surface-variant whitespace-nowrap">{formatFechaCorta(f.fecha_pago)}</td>
                  <td className="px-6 py-3 text-right font-medium text-on-surface">{formatMonto(Number(f.monto_bruto))}</td>
                  <td className="px-6 py-3 text-right text-on-surface-variant">{f.monto_neto != null ? formatMonto(Number(f.monto_neto)) : '—'}</td>
                  <td className="px-6 py-3 text-on-surface-variant">{f.profiles.razon_social ?? '—'}</td>
                  <td className="px-6 py-3 text-on-surface-variant">{f.profiles.cuit ?? '—'}</td>
                  <td className="px-6 py-3 text-on-surface-variant">{f.profiles.condicion_iva ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Seccion>

        <Seccion label="Próximos vencimientos" vacio={filasVencimientos.length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/10">
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Prestador</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Plan</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Monto</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Vence</th>
              </tr>
            </thead>
            <tbody>
              {filasVencimientos.map((f) => (
                <tr key={f.id} className="border-b border-outline-variant/5 hover:bg-surface-container-lowest transition-colors">
                  <td className="px-6 py-3">
                    <p className="font-medium text-on-surface">{f.profiles.nombre} {f.profiles.apellido}</p>
                    <p className="text-xs text-on-surface-variant">{f.profiles.email}</p>
                  </td>
                  <td className="px-6 py-3 text-on-surface-variant">{PLAN_LABELS[f.plan ?? ''] ?? f.plan ?? '—'}</td>
                  <td className="px-6 py-3 text-right font-medium text-on-surface">{formatMonto(Number(f.monto))}</td>
                  <td className="px-6 py-3 text-on-surface-variant whitespace-nowrap">{formatFechaCorta(f.suscripcion_fin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Seccion>

        <Seccion label="Pagos fallidos" vacio={filasFallos.length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/10">
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Prestador</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Plan</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Motivo</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Monto</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {filasFallos.map((f) => (
                <tr key={f.id} className="border-b border-outline-variant/5 hover:bg-surface-container-lowest transition-colors">
                  <td className="px-6 py-3">
                    <p className="font-medium text-on-surface">{f.profiles.nombre} {f.profiles.apellido}</p>
                    <p className="text-xs text-on-surface-variant">{f.profiles.email}</p>
                  </td>
                  <td className="px-6 py-3 text-on-surface-variant">{PLAN_LABELS[f.plan ?? ''] ?? f.plan ?? '—'}</td>
                  <td className="px-6 py-3 text-on-surface-variant">{f.tipo}</td>
                  <td className="px-6 py-3 text-right font-medium text-on-surface">{formatMonto(Number(f.monto))}</td>
                  <td className="px-6 py-3 text-on-surface-variant whitespace-nowrap">{formatFechaCorta(f.fecha)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Seccion>
      </div>
    </div>
  )
}
