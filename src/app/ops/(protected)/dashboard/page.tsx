import { requireAdminUser } from '@/lib/ops/auth'
import { createClient } from '@/lib/supabase/server'
import { serviceClient } from '@/lib/supabase/service'
import { format, parseISO, startOfMonth } from 'date-fns'
import { es } from 'date-fns/locale'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'

export const metadata = { title: 'Dashboard — Klia Ops' }

function MetricCard({
  label,
  value,
  sub,
  subNeto,
  icon,
  color = 'text-primary',
}: {
  label: string
  value: string | number
  sub?: string
  subNeto?: string
  icon: string
  color?: string
}) {
  return (
    <div className="bg-white rounded-2xl p-5 border border-outline-variant/20 shadow-sm flex items-start gap-4">
      <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center shrink-0">
        <span className={`material-symbols-outlined text-[22px] ${color}`}>{icon}</span>
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant mb-0.5">{label}</p>
        <p className="text-2xl font-bold text-on-surface">{value}</p>
        {sub && <p className="text-xs text-on-surface-variant mt-0.5">{sub}</p>}
        {subNeto && <p className="text-xs text-on-surface-variant opacity-70">{subNeto}</p>}
      </div>
    </div>
  )
}

const PLAN_LABELS: Record<string, string> = {
  esencial: 'Esencial',
  profesional: 'Profesional',
  premium: 'Premium',
}

function formatMonto(monto: number): string {
  return `$${monto.toLocaleString('es-AR')}`
}

export default async function OpsDashboardPage() {
  await requireAdminUser()
  const supabase = createClient()
  const serviceSupabase = serviceClient()

  // Mes calendario actual en hora Argentina, no en UTC (el server corre en
  // UTC — a las 21-23hs ART del último día del mes, startOfMonth en UTC
  // todavía cuenta como mes anterior si no se convierte).
  const ahoraAR = toZonedTime(new Date(), ARGENTINA_TZ)
  const inicioMes = fromZonedTime(startOfMonth(ahoraAR), ARGENTINA_TZ).toISOString()

  const [
    { count: totalPrestadores },
    { count: nuevosEsteMes },
    { count: enTrial },
    { count: accesoBloqueado },
    { data: ultimosPrestadores },
    { data: pagosDelMes },
    { count: debitosRechazados },
    { count: pendientesDePago },
    { data: ultimosPagos },
    { count: totalPacientes },
  ] = await Promise.all([
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).gte('created_at', inicioMes),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('estado_cuenta', 'trial'),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('estado_cuenta', 'bloqueada'),
    supabase.from('profiles').select('id, nombre, apellido, email, especialidad, created_at').order('created_at', { ascending: false }).limit(10),
    // Pagos aprobados este mes (cobros reales, no altas de suscripción) — excluye cuentas de prueba
    serviceSupabase
      .from('pagos_suscripcion')
      .select('monto_bruto, monto_neto, terapeuta_id, profiles!inner(es_cuenta_prueba)')
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .gte('fecha_pago', inicioMes),
    // Pausadas este mes (débitos rechazados) — service role: suscripciones
    // no es legible por el cliente de sesión del admin vía RLS.
    serviceSupabase.from('suscripciones').select('*', { count: 'exact', head: true }).eq('estado', 'paused').gte('updated_at', inicioMes),
    // Pendientes totales
    serviceSupabase.from('suscripciones').select('*', { count: 'exact', head: true }).eq('estado', 'pending'),
    // Últimos 10 pagos recibidos (cualquier mes) — excluye cuentas de prueba
    serviceSupabase
      .from('pagos_suscripcion')
      .select('id, terapeuta_id, plan, monto_bruto, monto_neto, fecha_pago, profiles!inner(nombre, apellido, es_cuenta_prueba)')
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .order('fecha_pago', { ascending: false })
      .limit(10),
    // Total pacientes (service role para bypass RLS)
    serviceSupabase.from('pacientes').select('*', { count: 'exact', head: true }),
  ])

  const pagosDelMesArr = pagosDelMes ?? []
  const ingresosMesBruto = pagosDelMesArr.reduce((acc, p) => acc + Number(p.monto_bruto ?? 0), 0)
  // El neto es lo que realmente entra a Klia — un pago sin monto_neto (MP
  // todavía no lo informó) se excluye del total en vez de taparlo con el
  // bruto, que incluye la comisión de MP y nunca es lo que se cobra.
  const pagosConNeto = pagosDelMesArr.filter((p) => p.monto_neto != null)
  const ingresosMesNeto = pagosConNeto.reduce((acc, p) => acc + Number(p.monto_neto), 0)
  const pagosSinNeto = pagosDelMesArr.length - pagosConNeto.length

  return (
    <div className="px-6 md:px-8 pt-8 pb-20 max-w-[1200px]">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-on-surface tracking-tight">Dashboard</h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {format(new Date(), "EEEE d 'de' MMMM yyyy", { locale: es })}
        </p>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <MetricCard label="Prestadores activos" value={totalPrestadores ?? 0} icon="groups" color="text-primary" />
        <MetricCard label="En período de prueba" value={enTrial ?? 0} sub="Estado trial activo" icon="hourglass_empty" color="text-amber-500" />
        <MetricCard label="Acceso bloqueado" value={accesoBloqueado ?? 0} sub="Pago fallido o cancelado" icon="block" color="text-error" />
        <MetricCard label="Nuevos este mes" value={nuevosEsteMes ?? 0} icon="person_add" color="text-green-600" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <MetricCard
          label="Ingresos del mes"
          value={pagosDelMesArr.length > 0 ? formatMonto(ingresosMesNeto) : '—'}
          sub={pagosDelMesArr.length > 0 ? `Bruto: ${formatMonto(ingresosMesBruto)}` : 'Sin cobros este mes'}
          subNeto={pagosSinNeto > 0 ? `${pagosSinNeto} pago${pagosSinNeto === 1 ? '' : 's'} sin neto` : undefined}
          icon="payments"
          color="text-primary"
        />
        <MetricCard
          label="Débitos rechazados"
          value={debitosRechazados ?? 0}
          sub="Este mes"
          icon="money_off"
          color="text-error"
        />
        <MetricCard
          label="Pendientes de pago"
          value={pendientesDePago ?? 0}
          sub="Suscripciones sin confirmar"
          icon="pending"
          color="text-amber-500"
        />
        <MetricCard
          label="Total pacientes activos"
          value={totalPacientes ?? 0}
          sub="En todas las cuentas"
          icon="person_heart"
          color="text-green-600"
        />
      </div>

      {/* Tablas */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Últimos prestadores registrados */}
        <div className="xl:col-span-2 bg-white rounded-2xl border border-outline-variant/20 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-variant/10">
            <h2 className="text-sm font-bold text-on-surface">Últimos prestadores registrados</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-outline-variant/10">
                  <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Nombre</th>
                  <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Especialidad</th>
                  <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Registro</th>
                </tr>
              </thead>
              <tbody>
                {(ultimosPrestadores ?? []).map((p) => (
                  <tr key={p.id} className="border-b border-outline-variant/5 hover:bg-surface-container-lowest transition-colors">
                    <td className="px-6 py-3">
                      <p className="font-medium text-on-surface">{p.nombre} {p.apellido}</p>
                      <p className="text-xs text-on-surface-variant">{p.email}</p>
                    </td>
                    <td className="px-6 py-3 text-on-surface-variant">{p.especialidad ?? '—'}</td>
                    <td className="px-6 py-3 text-on-surface-variant whitespace-nowrap">
                      {format(toZonedTime(parseISO(p.created_at), ARGENTINA_TZ), 'd MMM yyyy', { locale: es })}
                    </td>
                  </tr>
                ))}
                {(ultimosPrestadores ?? []).length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-6 py-10 text-center text-on-surface-variant text-sm">
                      Sin prestadores registrados aún.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Últimos pagos recibidos */}
        <div className="bg-white rounded-2xl border border-outline-variant/20 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-variant/10">
            <h2 className="text-sm font-bold text-on-surface">Últimos pagos recibidos</h2>
          </div>
          {(ultimosPagos ?? []).length === 0 ? (
            <div className="px-6 py-10 text-center text-on-surface-variant">
              <span className="material-symbols-outlined text-4xl opacity-20 mb-3 block">payments</span>
              <p className="text-sm">Sin pagos registrados aún.</p>
            </div>
          ) : (
            <ul className="divide-y divide-outline-variant/10">
              {(ultimosPagos ?? []).map((p) => {
                const perfil = p.profiles as unknown as { nombre: string; apellido: string } | null
                return (
                  <li key={p.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-on-surface truncate">
                        {perfil ? `${perfil.nombre} ${perfil.apellido}` : '—'}
                      </p>
                      <p className="text-xs text-on-surface-variant">
                        {PLAN_LABELS[p.plan ?? ''] ?? p.plan ?? '—'}
                      </p>
                      <p className="text-[11px] text-on-surface-variant opacity-60 mt-0.5">
                        {format(toZonedTime(parseISO(p.fecha_pago), ARGENTINA_TZ), "d MMM yyyy", { locale: es })}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-green-600">
                      {p.monto_neto != null ? formatMonto(Number(p.monto_neto)) : '—'}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
