import Link from 'next/link'
import { requireAdminUser } from '@/lib/ops/auth'
import { serviceClient } from '@/lib/supabase/service'
import { addMonths, format, isValid, parse, startOfMonth } from 'date-fns'
import { es } from 'date-fns/locale'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'
import SelectorMesFacturacion from '@/components/ops/SelectorMesFacturacion'

export const metadata = { title: 'Facturación — Klia Ops' }

const PLAN_LABELS: Record<string, string> = {
  esencial: 'Esencial',
  profesional: 'Profesional',
  premium: 'Premium',
}

const HISTORIAL_PAGE_SIZE = 20
const MESES_HACIA_ATRAS = 24

function formatMonto(monto: number): string {
  return `$${monto.toLocaleString('es-AR')}`
}

function formatFechaCorta(iso: string): string {
  return format(toZonedTime(new Date(iso), ARGENTINA_TZ), 'd MMM yyyy', { locale: es })
}

// Resuelve el mes seleccionado (?mes=YYYY-MM) contra el mes calendario
// actual en hora Argentina, nunca contra la hora del servidor (UTC).
function resolverMesSeleccionado(mesParam: string | undefined, ahoraAR: Date) {
  const base = startOfMonth(ahoraAR)
  let mesBase = base
  if (mesParam && /^\d{4}-\d{2}$/.test(mesParam)) {
    const parseado = parse(mesParam, 'yyyy-MM', base)
    if (isValid(parseado)) mesBase = startOfMonth(parseado)
  }
  return {
    inicio: fromZonedTime(mesBase, ARGENTINA_TZ).toISOString(),
    fin: fromZonedTime(startOfMonth(addMonths(mesBase, 1)), ARGENTINA_TZ).toISOString(),
    valor: format(mesBase, 'yyyy-MM'),
    label: format(mesBase, 'MMMM yyyy', { locale: es }),
  }
}

function opcionesDeMes(ahoraAR: Date): { valor: string; label: string }[] {
  const opciones: { valor: string; label: string }[] = []
  for (let i = 0; i < MESES_HACIA_ATRAS; i++) {
    const mes = addMonths(startOfMonth(ahoraAR), -i)
    opciones.push({ valor: format(mes, 'yyyy-MM'), label: format(mes, 'MMMM yyyy', { locale: es }) })
  }
  return opciones
}

type PerfilBasico = { nombre: string; apellido: string; email: string }
type PerfilFacturacion = PerfilBasico & { cuit: string | null; condicion_iva: string | null; razon_social: string | null }

function MetricCard({
  label,
  value,
  sub,
  subWarn,
  icon,
  color = 'text-primary',
}: {
  label: string
  value: string | number
  sub?: string
  subWarn?: string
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
      {subWarn && <p className="text-xs text-amber-600 mt-0.5">{subWarn}</p>}
    </div>
  )
}

function Seccion({ label, children, vacio }: { label: string; children: React.ReactNode; vacio: boolean }) {
  return (
    <div className="bg-white rounded-2xl border border-outline-variant/20 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-outline-variant/10">
        <h2 className="text-sm font-bold text-on-surface capitalize">{label}</h2>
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

export default async function FacturacionPage({
  searchParams,
}: {
  searchParams: { mes?: string; pagina?: string }
}) {
  await requireAdminUser()
  const db = serviceClient()

  // Mes calendario real (hoy), en hora Argentina — usado para las métricas
  // operativas que miran "lo que vence/vencio este mes" independientemente
  // del mes histórico que se esté mirando en el selector.
  const ahoraAR = toZonedTime(new Date(), ARGENTINA_TZ)
  const inicioMesActual = fromZonedTime(startOfMonth(ahoraAR), ARGENTINA_TZ).toISOString()
  const finMesActual = fromZonedTime(startOfMonth(addMonths(ahoraAR, 1)), ARGENTINA_TZ).toISOString()
  const ahoraISO = new Date().toISOString()

  // Mes seleccionado por el selector (?mes=YYYY-MM) — filtra "Ingresos del
  // mes" y "Prestadores que pagaron", puede ser un mes pasado.
  const mesSeleccionado = resolverMesSeleccionado(searchParams.mes, ahoraAR)

  const paginaHistorial = Math.max(1, Number(searchParams.pagina) || 1)
  const desdeHistorial = (paginaHistorial - 1) * HISTORIAL_PAGE_SIZE
  const hastaHistorial = desdeHistorial + HISTORIAL_PAGE_SIZE - 1

  const [
    { data: pagosDelMes },
    { count: pendientesDePago },
    { count: debitosRechazados },
    { data: pendientesDeCobroRows },
    { data: prestadoresQuePagaron },
    { data: proximosCobros },
    { data: pagosRechazados },
    { data: suscripcionesPausadas },
    { data: historialCobros, count: totalHistorial },
  ] = await Promise.all([
    db
      .from('pagos_suscripcion')
      .select('monto_bruto, monto_neto, profiles!inner(es_cuenta_prueba)')
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .gte('fecha_pago', mesSeleccionado.inicio)
      .lt('fecha_pago', mesSeleccionado.fin),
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
      .gte('updated_at', inicioMesActual),
    db
      .from('suscripciones')
      .select('monto, profiles!inner(es_cuenta_prueba)')
      .eq('estado', 'authorized')
      .eq('profiles.es_cuenta_prueba', false)
      .lte('suscripcion_fin', finMesActual),
    db
      .from('pagos_suscripcion')
      .select('id, plan, monto_bruto, monto_neto, fecha_pago, profiles!inner(nombre, apellido, email, cuit, condicion_iva, razon_social, es_cuenta_prueba)')
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .gte('fecha_pago', mesSeleccionado.inicio)
      .lt('fecha_pago', mesSeleccionado.fin)
      .order('fecha_pago', { ascending: false }),
    db
      .from('suscripciones')
      .select('id, plan, monto, suscripcion_fin, profiles!inner(nombre, apellido, email, es_cuenta_prueba)')
      .eq('estado', 'authorized')
      .eq('profiles.es_cuenta_prueba', false)
      .not('suscripcion_fin', 'is', null)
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
    db
      .from('pagos_suscripcion')
      .select('id, plan, monto_bruto, monto_neto, fecha_pago, profiles!inner(nombre, apellido, es_cuenta_prueba)', { count: 'exact' })
      .eq('estado', 'approved')
      .eq('profiles.es_cuenta_prueba', false)
      .order('fecha_pago', { ascending: false })
      .range(desdeHistorial, hastaHistorial),
  ])

  const pagosDelMesArr = pagosDelMes ?? []
  const ingresosMesBruto = pagosDelMesArr.reduce((acc, p) => acc + Number(p.monto_bruto ?? 0), 0)
  // El neto es lo que realmente entra a Klia — un pago sin monto_neto (MP
  // todavía no lo informó) se excluye del total en vez de taparlo con el
  // bruto, que incluye la comisión de MP y nunca es lo que se cobra.
  const pagosDelMesConNeto = pagosDelMesArr.filter((p) => p.monto_neto != null)
  const ingresosMesNeto = pagosDelMesConNeto.reduce((acc, p) => acc + Number(p.monto_neto), 0)
  const pagosDelMesSinNeto = pagosDelMesArr.length - pagosDelMesConNeto.length

  const pendientesDeCobroCantidad = (pendientesDeCobroRows ?? []).length
  const pendientesDeCobroMonto = (pendientesDeCobroRows ?? []).reduce((acc, s) => acc + Number(s.monto ?? 0), 0)

  type FilaPrestadorPago = { id: string; plan: string | null; monto_bruto: number; monto_neto: number | null; fecha_pago: string; profiles: PerfilFacturacion }
  const filasPrestadores = (prestadoresQuePagaron ?? []) as unknown as FilaPrestadorPago[]

  type FilaCobro = { id: string; plan: string | null; monto: number; suscripcion_fin: string; profiles: PerfilBasico }
  const filasProximosCobros = (proximosCobros ?? []) as unknown as FilaCobro[]

  type FilaHistorial = { id: string; plan: string | null; monto_bruto: number; monto_neto: number | null; fecha_pago: string; profiles: PerfilBasico }
  const filasHistorial = (historialCobros ?? []) as unknown as FilaHistorial[]
  const totalPaginasHistorial = Math.max(1, Math.ceil((totalHistorial ?? 0) / HISTORIAL_PAGE_SIZE))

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

  const hrefHistorial = (pagina: number) => {
    const params = new URLSearchParams()
    params.set('mes', mesSeleccionado.valor)
    if (pagina > 1) params.set('pagina', String(pagina))
    return `/ops/facturacion?${params.toString()}`
  }

  return (
    <div className="px-6 md:px-8 pt-8 pb-20 max-w-[1200px]">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-on-surface tracking-tight">Facturación</h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Ingresos, suscripciones y estado de pagos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-on-surface-variant">Período:</span>
          <SelectorMesFacturacion opciones={opcionesDeMes(ahoraAR)} valor={mesSeleccionado.valor} />
        </div>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <MetricCard
          label="Ingresos del mes"
          value={pagosDelMesArr.length > 0 ? formatMonto(ingresosMesNeto) : '—'}
          sub={pagosDelMesArr.length > 0 ? `Bruto: ${formatMonto(ingresosMesBruto)}` : 'Sin cobros en el período'}
          subWarn={pagosDelMesSinNeto > 0 ? `${pagosDelMesSinNeto} pago${pagosDelMesSinNeto === 1 ? '' : 's'} sin neto` : undefined}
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
        <MetricCard
          label="Pendientes de cobro"
          value={pendientesDeCobroCantidad}
          sub={pendientesDeCobroCantidad > 0 ? `${formatMonto(pendientesDeCobroMonto)} bruto` : 'Al día'}
          icon="schedule"
          color="text-amber-500"
        />
      </div>

      {/* Tablas de detalle */}
      <div className="space-y-6">
        <Seccion label={`Prestadores que pagaron en ${mesSeleccionado.label}`} vacio={filasPrestadores.length === 0}>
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

        <Seccion label="Próximos cobros" vacio={filasProximosCobros.length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/10">
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Prestador</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Plan</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Monto (bruto)</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Vence</th>
              </tr>
            </thead>
            <tbody>
              {filasProximosCobros.map((f) => {
                const atrasado = new Date(f.suscripcion_fin) < new Date(ahoraISO)
                return (
                  <tr key={f.id} className="border-b border-outline-variant/5 hover:bg-surface-container-lowest transition-colors">
                    <td className="px-6 py-3">
                      <p className="font-medium text-on-surface">{f.profiles.nombre} {f.profiles.apellido}</p>
                      <p className="text-xs text-on-surface-variant">{f.profiles.email}</p>
                    </td>
                    <td className="px-6 py-3 text-on-surface-variant">{PLAN_LABELS[f.plan ?? ''] ?? f.plan ?? '—'}</td>
                    <td className="px-6 py-3 text-right font-medium text-on-surface">{formatMonto(Number(f.monto))}</td>
                    <td className="px-6 py-3 whitespace-nowrap">
                      <span className="text-on-surface-variant">{formatFechaCorta(f.suscripcion_fin)}</span>
                      {atrasado && (
                        <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-error align-middle">
                          Atrasado
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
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

        <Seccion label="Historial de cobros" vacio={filasHistorial.length === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/10">
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Prestador</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Plan</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Fecha</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Bruto</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">Neto</th>
              </tr>
            </thead>
            <tbody>
              {filasHistorial.map((f) => (
                <tr key={f.id} className="border-b border-outline-variant/5 hover:bg-surface-container-lowest transition-colors">
                  <td className="px-6 py-3">
                    <p className="font-medium text-on-surface">{f.profiles.nombre} {f.profiles.apellido}</p>
                  </td>
                  <td className="px-6 py-3 text-on-surface-variant">{PLAN_LABELS[f.plan ?? ''] ?? f.plan ?? '—'}</td>
                  <td className="px-6 py-3 text-on-surface-variant whitespace-nowrap">{formatFechaCorta(f.fecha_pago)}</td>
                  <td className="px-6 py-3 text-right font-medium text-on-surface">{formatMonto(Number(f.monto_bruto))}</td>
                  <td className="px-6 py-3 text-right text-on-surface-variant">{f.monto_neto != null ? formatMonto(Number(f.monto_neto)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {totalPaginasHistorial > 1 && (
            <div className="flex items-center justify-between px-6 py-3 border-t border-outline-variant/10 text-sm">
              <span className="text-on-surface-variant">
                Página {paginaHistorial} de {totalPaginasHistorial}
              </span>
              <div className="flex gap-2">
                {paginaHistorial > 1 ? (
                  <Link href={hrefHistorial(paginaHistorial - 1)} className="btn-secondary px-3 py-1.5 text-xs">
                    Anterior
                  </Link>
                ) : (
                  <span className="px-3 py-1.5 text-xs text-on-surface-variant opacity-40">Anterior</span>
                )}
                {paginaHistorial < totalPaginasHistorial ? (
                  <Link href={hrefHistorial(paginaHistorial + 1)} className="btn-secondary px-3 py-1.5 text-xs">
                    Siguiente
                  </Link>
                ) : (
                  <span className="px-3 py-1.5 text-xs text-on-surface-variant opacity-40">Siguiente</span>
                )}
              </div>
            </div>
          )}
        </Seccion>
      </div>
    </div>
  )
}
