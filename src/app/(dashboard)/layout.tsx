import { redirect } from 'next/navigation'
import Script from 'next/script'
import { createClient } from '@/lib/supabase/server'
import { serviceClient } from '@/lib/supabase/service'
import dynamic from 'next/dynamic'
import { getModulosConfig } from '@/lib/modulos'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { obtenerDatosAgendaTurno } from '@/lib/agenda/datosAgendaTurno'
import ChatSoporte from '@/components/soporte/ChatSoporte'
import { cortarSiVencio } from '@/lib/suscripcion/cancelacion'
import { activarSiEsperaCobro } from '@/lib/suscripcion/primer-cobro'
import { COLUMNAS_PROFILE } from '@/lib/profile-columnas'

const AppShell = dynamic(
  () => import('@/components/layout/AppShell'),
  {
    ssr: false,
    loading: () => (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#FAFBFC',
      }}>
        <div style={{ color: '#001a48', fontSize: 14 }}>Cargando...</div>
      </div>
    ),
  }
)

const OnboardingWizard = dynamic(
  () => import('@/components/onboarding/OnboardingWizard'),
  { ssr: false }
)


export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) redirect('/login')

  const [{ data: profile, error: profileError }, modulos] = await Promise.all([
    supabase.from('profiles').select(COLUMNAS_PROFILE).eq('id', efectivo.terapeutaId).single(),
    getModulosConfig(supabase),
  ])

  if (profileError) console.error('[layout] error leyendo el perfil', efectivo.terapeutaId, profileError.code, profileError.message)
  if (!profile) redirect('/login')

  const db = serviceClient()

  // Auto-bloquear si el trial venció, salvo que haya contratado y el primer
  // cobro siga en proceso
  if (profile.estado_cuenta === 'trial' && profile.trial_fin && new Date(profile.trial_fin) < new Date()) {
    const planEnProceso = await activarSiEsperaCobro(db, efectivo.terapeutaId)
    if (!planEnProceso) {
      // Con service_role: la sesión no puede escribir estado_cuenta. Acá
      // terapeutaId es el usuario autenticado; la cuenta del profesional de una
      // asistente la bloquea el cron bloquear-trials.
      if (!efectivo.esColaborador) {
        const { error } = await db.from('profiles').update({ estado_cuenta: 'bloqueada' }).eq('id', efectivo.terapeutaId)
        if (error) console.error('[layout] no se pudo bloquear la prueba vencida', efectivo.terapeutaId, error.code, error.message)
      }
      redirect('/cuenta-bloqueada')
    }
    Object.assign(profile, { estado_cuenta: 'activa', plan: planEnProceso })
  }

  if (profile.estado_cuenta === 'bloqueada' || profile.estado_cuenta === 'cancelada') {
    redirect('/cuenta-bloqueada')
  }

  // Suscripción cancelada con el período pago ya vencido. Solo con datos
  // guardados (no consulta a Mercado Pago) y con service_role, porque una
  // asistente no puede leer la suscripción de su profesional.
  if (await cortarSiVencio(db, profile)) redirect('/cuenta-bloqueada')

  const showOnboarding = !efectivo.esColaborador && !profile.onboarding_completed && !profile.onboarding_skipped

  const { sedesActivas, tiposTurno, tiposTurnoHabilitado } = await obtenerDatosAgendaTurno(db, efectivo.terapeutaId, profile.plan ?? '')

  return (
    <>
      {/* Zoho SalesIQ — solo acá, nunca en el layout raíz: visible únicamente
          para el profesional autenticado, nunca en /login, /registro, /ops
          ni en el portal público de reservas (/p/[slug], que no tiene
          layout propio y hereda solo el raíz). */}
      <Script id="zsiq-init" strategy="afterInteractive">
        {`window.$zoho=window.$zoho || {};$zoho.salesiq=$zoho.salesiq||{ready:function(){}}`}
      </Script>
      <Script
        id="zsiqscript"
        src="https://salesiq.zohopublic.com/widget?wc=siq195479a499f719dd02043e3c9eb1e5e6"
        strategy="afterInteractive"
      />
      <AppShell
        profile={profile}
        modulos={modulos}
        tiposTurno={tiposTurno}
        tiposTurnoHabilitado={tiposTurnoHabilitado}
        sedesParaTurno={sedesActivas}
      >{children}</AppShell>
      {showOnboarding && (
        <OnboardingWizard
          nombreProfesional={profile.nombre}
          initialMatricula={profile.matricula}
          initialTelefono={profile.telefono}
          initialProvincia={profile.provincia}
          initialMaxStepReached={profile.onboarding_max_step_reached}
          initialEspecialidad={profile.especialidad}
        />
      )}
      <ChatSoporte />
    </>
  )
}
