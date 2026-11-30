import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PacienteDetalle from '@/components/pacientes/PacienteDetalle'
import PacienteHeader, { type SummaryData } from '@/components/pacientes/PacienteHeader'
import PacienteTabs, { type PacienteTabKey } from '@/components/pacientes/PacienteTabs'
import { combinarObrasSociales } from '@/lib/obras-sociales'
import { calcularDeudaMes, resolverPoliticaInasistencia, sesionGeneraDeuda } from '@/lib/deuda'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { puedeUsarPortal } from '@/lib/portal/acceso'
import { getModulosConfig, puedeAcceder, puedeUsarWhatsApp } from '@/lib/modulos'
import { serviceClient } from '@/lib/supabase/service'
import type { Paciente, PacienteColaboradorRow } from '@/types/database'

export const metadata = { title: 'Paciente — KLIA' }
// Mismo motivo que /agenda y /cobros — evitar que el Data Cache de Next.js
// sirva saldo/turnos stale tras registrar un pago o eliminar un turno.
export const dynamic = 'force-dynamic'

export default async function PacienteDetallePage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { tab?: string; edit?: string }
}) {
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) redirect('/login')

  let paciente: Paciente | null
  if (efectivo.esColaborador) {
    // Misma razón que en pacientes/page.tsx: la colaboradora no tiene
    // policy de SELECT sobre `pacientes` (columnas clínicas), así que
    // resolvemos por get_pacientes_colaborador() y filtramos por id acá,
    // ya que la función no acepta un id como parámetro.
    const { data: todosPacientesRaw } = await supabase.rpc('get_pacientes_colaborador')
    const todosPacientes = (todosPacientesRaw ?? []) as PacienteColaboradorRow[]
    const encontrado = todosPacientes.find((p) => p.id === params.id)
    // get_pacientes_colaborador() ya devuelve avatar_path/avatar_updated_at
    // (agregados a su SELECT, Fase 3b) — vienen en el spread de abajo. Solo
    // avatar_origen sigue sin estar en esa RPC, así que se completa aparte
    // con service_role. Seguro: la colaboradora ya está autorizada a ver
    // este paciente (está en la lista que la RPC le devolvió) y el avatar
    // es un dato no clínico.
    const avatarOrigenFila = encontrado
      ? (await serviceClient()
          .from('pacientes')
          .select('avatar_origen')
          .eq('id', params.id)
          .eq('terapeuta_id', encontrado.terapeuta_id)
          .maybeSingle()).data
      : null
    paciente = encontrado ? ({
      ...encontrado,
      notas: null,
      motivo_consulta: null,
      codigo_diagnostico: null,
      gravedad_estimada: null,
      fecha_inicio_tratamiento: null,
      avatar_origen: avatarOrigenFila?.avatar_origen ?? null,
    } as Paciente) : null
  } else {
    const { data } = await supabase
      .from('pacientes')
      .select('*')
      .eq('id', params.id)
      .eq('terapeuta_id', efectivo.terapeutaId)
      .single()
    paciente = data
  }

  const [{ data: profile }, turnosRes, notasRes, medicacionesRes, profOSRes, { data: turnoRecurrente }, { data: googleTokens }, { data: osValidadasData }] = await Promise.all([
    supabase
      .from('profiles')
      .select('cobrar_inasistencias, nombre, apellido, especialidad, matricula, matricula_tipo, matricula_provincia, direccion, localidad, provincia, email, telefono, firma_sello_url, plan, estado_cuenta, antropometria_activa')
      .eq('id', efectivo.terapeutaId)
      .single(),
    supabase
      .from('turnos')
      .select('*')
      .eq('paciente_id', params.id)
      .eq('terapeuta_id', efectivo.terapeutaId)
      .order('fecha_hora', { ascending: true }),
    supabase
      .from('notas_clinicas')
      .select('id', { count: 'exact', head: true })
      .eq('paciente_id', params.id)
      .eq('terapeuta_id', efectivo.terapeutaId)
      .not('borrador', 'is', true),
    supabase
      .from('medicacion_paciente')
      .select('*')
      .eq('paciente_id', params.id)
      .eq('terapeuta_id', efectivo.terapeutaId)
      .order('created_at'),
    supabase
      .from('profesional_obras_sociales')
      .select('*')
      .eq('terapeuta_id', efectivo.terapeutaId)
      .eq('activa', true)
      .order('nombre'),
    supabase
      .from('turnos_recurrentes')
      .select('dia_semana, hora')
      .eq('terapeuta_id', efectivo.terapeutaId)
      .eq('paciente_id', params.id)
      .eq('activo', true)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('google_calendar_tokens')
      .select('id')
      .eq('terapeuta_id', efectivo.terapeutaId)
      .maybeSingle(),
    supabase
      .from('obras_sociales')
      .select('nombre')
      .eq('validada', true),
  ])

  if (!paciente) notFound()

  const turnos = turnosRes.data || []
  const now = new Date()
  const sesionesRealizadas = turnos.filter((t) => t.estado === 'realizado').length
  const proximaSesion = turnos.find((t) => new Date(t.fecha_hora) >= now && t.estado !== 'cancelado' && t.estado !== 'no_asistio') || null
  const tratamientoDesde = turnos[0]?.fecha_hora ?? paciente.created_at
  // Mismo cálculo que Cobros/DetallePacienteSlide (src/lib/deuda.ts) — antes se
  // sumaba el monto bruto de toda sesión no pagada al 100%, ignorando pagos
  // parciales ya registrados (monto_pagado), lo que inflaba el saldo mostrado
  // acá muy por encima del saldo real pendiente.
  const cobrarInasistencia = resolverPoliticaInasistencia(paciente.cobrar_inasistencias, profile?.cobrar_inasistencias ?? false)
  const deudaResumen = calcularDeudaMes(turnos, cobrarInasistencia)
  const montoImpago = Object.values(deudaResumen.montoPendiente).reduce((sum, v) => sum + (v ?? 0), 0)
  const impagos = turnos.filter((t) => {
    if (!sesionGeneraDeuda(t.estado, cobrarInasistencia)) return false
    if (t.pagado) return false
    const cobrado = Math.min(t.monto_pagado ?? 0, t.monto ?? 0)
    return (t.monto ?? 0) - cobrado > 0
  }).length

  const summary: SummaryData = {
    sesionesRealizadas,
    proximaSesion,
    tratamientoDesde,
    impagos,
    montoImpago,
  }

  const historialCount = notasRes.count || 0
  const medicaciones = medicacionesRes.data ?? []
  const tieneDrive = !!googleTokens

  // Registro (portal del paciente) depende de la especialidad Y del plan —
  // a diferencia de Antropometría/Plan Alimentario/Hábitos, que solo miran
  // la especialidad. Solo se consulta si la especialidad ya calificaría.
  const habilitaRegistro = profile?.especialidad === 'Nutrición'
    ? await puedeUsarPortal(supabase, efectivo.terapeutaId)
    : false

  // Antropometría es la única de las tres (Antropometría/Plan Alimentario/Hábitos) que
  // además depende de este toggle explícito del profesional, no solo de la especialidad.
  const antropometriaActiva = profile?.antropometria_activa ?? (profile?.especialidad === 'Nutrición')

  const modulos = await getModulosConfig(supabase)
  const puedeVerCobros = puedeAcceder('cobros', profile?.plan ?? '', modulos)
  const puedeVerInformes = puedeAcceder('informes', profile?.plan ?? '', modulos)
  const mostrarRecordatorioEmail = puedeAcceder('recordatorios_email', profile?.plan ?? '', modulos)
  const mostrarRecordatorioWhatsapp = await puedeUsarWhatsApp(supabase, efectivo.terapeutaId)

  const tab: PacienteTabKey =
    searchParams.tab === 'datos' ||
    searchParams.tab === 'historial' ||
    (searchParams.tab === 'informes' && puedeVerInformes) ||
    (searchParams.tab === 'archivos' && tieneDrive) ||
    searchParams.tab === 'admision' ||
    (searchParams.tab === 'composicion' && antropometriaActiva) ||
    searchParams.tab === 'plan-alimentario' ||
    searchParams.tab === 'habitos' ||
    searchParams.tab === 'refraccion' ||
    (searchParams.tab === 'facturacion' && puedeVerCobros) ||
    searchParams.tab === 'interconsultas' ||
    (searchParams.tab === 'registro' && habilitaRegistro)
      ? (searchParams.tab as PacienteTabKey)
      : 'resumen'

  const interconsultasRes = tab === 'interconsultas'
    ? await supabase.rpc('get_interconsultas', { p_paciente_id: params.id })
    : { data: [] }
  const interconsultas = (interconsultasRes.data ?? []) as Array<{
    nombre: string; apellido: string; especialidad: string | null; telefono: string | null; email: string | null
  }>

  const editMode = searchParams.edit === '1'
  const profObrasSociales = profOSRes.data ?? []

  // obras_sociales (validada = true) + nombres de OS propias del profesional,
  // sin duplicados (sin mayúsculas/tildes) y ordenada alfabéticamente. La
  // tabla es la única fuente — ya no hay lista fija.
  const profNombres = profObrasSociales.map((o) => o.nombre)
  const osValidadasNombres = (osValidadasData ?? []).map((o) => o.nombre)
  const obrasSociales = combinarObrasSociales(osValidadasNombres, profNombres)

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 md:px-7 pt-6 md:pt-8 pb-20">
      <PacienteHeader paciente={paciente} summary={summary} turnoRecurrente={turnoRecurrente ?? null} puedeVerCobros={puedeVerCobros} />
      <PacienteTabs
        pacienteId={paciente.id}
        active={tab}
        historialCount={historialCount}
        tieneDrive={tieneDrive}
        especialidad={profile?.especialidad}
        esColaborador={efectivo.esColaborador}
        puedeUsarPortal={habilitaRegistro}
        antropometriaActiva={antropometriaActiva}
        puedeVerCobros={puedeVerCobros}
        puedeVerInformes={puedeVerInformes}
      />
      <PacienteDetalle
        paciente={paciente}
        medicacionesIniciales={medicaciones}
        interconsultas={interconsultas}
        activeTab={tab}
        initialEdit={editMode}
        obrasSociales={obrasSociales}
        profObrasSociales={profObrasSociales}
        turnos={turnos}
        puedeVerCobros={puedeVerCobros}
        mostrarRecordatorioEmail={mostrarRecordatorioEmail}
        mostrarRecordatorioWhatsapp={mostrarRecordatorioWhatsapp}
        profesionalCobrarInasistencias={profile?.cobrar_inasistencias ?? false}
        profesionalData={profile ? {
          nombre: (profile as Record<string, unknown>).nombre as string ?? '',
          apellido: (profile as Record<string, unknown>).apellido as string ?? '',
          especialidad: (profile as Record<string, unknown>).especialidad as string | null ?? null,
          matricula: (profile as Record<string, unknown>).matricula as string | null ?? null,
          matricula_tipo: (profile as Record<string, unknown>).matricula_tipo as string | null ?? null,
          matricula_provincia: (profile as Record<string, unknown>).matricula_provincia as string | null ?? null,
          localidad: (profile as Record<string, unknown>).localidad as string | null ?? null,
          provincia: (profile as Record<string, unknown>).provincia as string | null ?? null,
          direccion: (profile as Record<string, unknown>).direccion as string | null ?? null,
          email: (profile as Record<string, unknown>).email as string ?? '',
          telefono: (profile as Record<string, unknown>).telefono as string | null ?? null,
          firma_sello_url: (profile as Record<string, unknown>).firma_sello_url as string | null ?? null,
        } : null}
        turnoRecurrente={turnoRecurrente ?? null}
        tieneDrive={tieneDrive}
        key={editMode ? 'edit' : 'view'}
      />
    </div>
  )
}
