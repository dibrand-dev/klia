import { redirect } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { mpPublicKey } from '@/lib/mercadopago'
import { createClient } from '@/lib/supabase/server'
import { IconChevronLeft } from '@/components/suscripcion/icons'
import styles from '@/components/suscripcion/checkout.module.css'
import { PLAN_NOMBRE } from '@/lib/suscripcion/planes-meta'
import CheckoutResumen from '@/components/suscripcion/CheckoutResumen'

export const metadata = { title: 'Checkout — KLIA' }

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: { preference_id?: string; plan?: string; monto?: string; modalidad?: string }
}) {
  const plan = searchParams.plan ?? ''
  const preferenceId = searchParams.preference_id ?? ''
  const modalidadParam = searchParams.modalidad === 'anual' ? 'anual' : 'mensual'
  let monto = Number(searchParams.monto ?? 0)

  if (!preferenceId || !plan || !monto) redirect('/planes')

  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/planes')

  // El anual hoy no se muestra (ver rediseño de /planes): si llega por URL,
  // se trata como mensual y el monto se recalcula desde `planes`, nunca
  // desde el query param (que traería el precio anual, incorrecto acá).
  if (modalidadParam === 'anual') {
    const { data: planData } = await supabase
      .from('planes')
      .select('precio_mensual')
      .eq('slug', plan)
      .eq('activo', true)
      .single()
    if (!planData) redirect('/planes')
    monto = Number(planData.precio_mensual)
  }

  const { data: modulosData } = await supabase
    .from('modulos_config')
    .select('modulo_id, nombre, planes')
    .eq('activo', true)
    .order('modulo_id')

  const modulosIncluidos = (modulosData ?? [])
    .filter((m) => m.planes.includes(plan))
    .map((m) => m.nombre)

  const planNombre = PLAN_NOMBRE[plan] ?? plan

  return (
    <div className={styles.page}>
      <header className={styles.tb}>
        <Image src="/logo.svg" alt="Klia" width={80} height={36} style={{ height: 36, width: 'auto' }} />
        <Link href="/cuenta-bloqueada" className={styles.tl}>
          <IconChevronLeft />
          Cambiar plan
        </Link>
      </header>

      <main style={{ width: '100%' }}>
        <section className={styles.hero}>
          <h1>Confirmá tu suscripción</h1>
        </section>

        <CheckoutResumen
          plan={plan}
          planNombre={planNombre}
          monto={monto}
          modulosIncluidos={modulosIncluidos}
          payerEmail={user.email ?? ''}
          publicKey={mpPublicKey}
        />
      </main>

      <footer style={{ marginTop: 'auto', padding: '22px 24px 28px', textAlign: 'center', fontSize: 12, color: '#AEB5C0', lineHeight: 1.7 }}>
        <span style={{ display: 'block', marginBottom: 4 }}>
          ¿Necesitás ayuda?{' '}
          <a href="mailto:hola@klia.com.ar" style={{ color: '#8A93A1', textDecoration: 'none', fontWeight: 500 }}>
            hola@klia.com.ar
          </a>
        </span>
        <a href="/privacidad" style={{ color: '#AEB5C0', textDecoration: 'none' }}>Política de Privacidad</a>
        <span style={{ color: '#AEB5C0', margin: '0 6px' }}>·</span>
        <span>© 2026 KLIA</span>
      </footer>
    </div>
  )
}
