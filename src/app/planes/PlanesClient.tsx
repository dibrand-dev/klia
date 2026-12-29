'use client'

import { useState } from 'react'
import Link from 'next/link'
import Logo from '@/components/ui/Logo'
import type { ModuloItem, PlanPrecio } from './page'
import { PLAN_TAGLINE } from '@/lib/suscripcion/planes-meta'
import { modulosNuevosPlan, limiteTexto } from '@/lib/suscripcion/comparacion'
import {
  IconCheck,
  IconClose,
  IconChevronDown,
  IconChevronLeft,
  IconAlertTriangle,
  IconCard,
  IconRibbon,
  PlanIcon,
} from '@/components/suscripcion/icons'
import CheckoutResumen from '@/components/suscripcion/CheckoutResumen'
import styles from './planes.module.css'

type Periodo = 'mensual' | 'anual'

type SelectedPlan = {
  slug: string
  nombre: string
  monto: number
  modalidad: Periodo
}

function formatPrecio(n: number) {
  return '$' + n.toLocaleString('es-AR')
}

export default function PlanesClient({
  mpPublicKey,
  modulos,
  planes,
  userEmail,
}: {
  mpPublicKey: string
  modulos: ModuloItem[]
  planes: PlanPrecio[]
  userEmail: string | null
}) {
  // El selector Mensual/Anual está oculto (ver PASO 2) pero la lógica de
  // modalidad se conserva intacta — hoy el anual se cobra mes a mes, así que
  // el período queda fijo en 'mensual' sin borrar el resto del flujo.
  const [periodo] = useState<Periodo>('mensual')
  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [selected, setSelected] = useState<SelectedPlan | null>(null)

  async function handleElegir(planId: string, planNombre: string) {
    setLoading(planId)
    setError(null)
    setSessionExpired(false)
    try {
      const res = await fetch('/api/suscripcion/crear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planId, modalidad: periodo }),
      })
      if (res.status === 401) {
        setSessionExpired(true)
        return
      }
      const data = await res.json()
      if (!res.ok || typeof data.monto !== 'number') throw new Error(data.error ?? 'Error')
      setSelected({ slug: planId, nombre: planNombre, monto: data.monto, modalidad: periodo })
    } catch {
      setError('No pudimos conectar con Mercado Pago. Intentá nuevamente.')
    } finally {
      setLoading(null)
    }
  }

  if (sessionExpired) {
    return (
      <div className={styles.page}>
        <header className={styles.tb}>
          <Link href="/"><Logo className="h-8 w-auto" /></Link>
          <Link href="/" className={styles.tl}>
            <IconChevronLeft />
            Volver a Klia
          </Link>
        </header>
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
          <section className={styles.sess}>
            <span className={styles.si}>
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" fill="none">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
            </span>
            <h1>Tu sesión venció</h1>
            <p>Por seguridad, cerramos tu sesión. Iniciá sesión de nuevo para elegir tu plan.</p>
            <Link href="/login" className={styles.go}>Iniciar sesión</Link>
          </section>
        </main>
        <footer className={styles.ft}>
          <p>Precios en pesos argentinos. Incluyen IVA.</p>
          <p>¿Tenés dudas? <a href="mailto:hola@klia.com.ar">Escribinos</a></p>
        </footer>
      </div>
    )
  }

  if (selected) {
    const modulosIncluidos = modulos.filter((m) => m.planes.includes(selected.slug)).map((m) => m.nombre)
    return (
      <div className={styles.page}>
        <header className={styles.tb}>
          <Link href="/"><Logo className="h-8 w-auto" /></Link>
          <button type="button" onClick={() => setSelected(null)} className={styles.tl} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <IconChevronLeft />
            Cambiar plan
          </button>
        </header>
        <main style={{ width: '100%' }}>
          <section style={{ padding: '36px 0 24px' }}>
            <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: '-0.02em', margin: 0, color: 'var(--navy)' }}>Confirmá tu suscripción</h1>
          </section>
          <CheckoutResumen
            plan={selected.slug}
            planNombre={selected.nombre}
            monto={selected.monto}
            modulosIncluidos={modulosIncluidos}
            payerEmail={userEmail ?? ''}
            publicKey={mpPublicKey}
          />
        </main>
        <footer className={styles.ft}>
          <p>Precios en pesos argentinos. Incluyen IVA.</p>
          <p>¿Tenés dudas? <a href="mailto:hola@klia.com.ar">Escribinos</a></p>
        </footer>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.tb}>
        <Link href="/"><Logo className="h-8 w-auto" /></Link>
        <Link href="/" className={styles.tl}>
          <IconChevronLeft />
          Volver a Klia
        </Link>
      </header>

      <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        <section className={styles.hero}>
          <h1>Elegí tu plan</h1>
          <p className={styles.lede}>Sin contratos. Cancelás cuando quieras.</p>

          {error && (
            <div className={styles.al} role="alert">
              <span className={styles.ai}><IconAlertTriangle /></span>
              <p>{error}</p>
              <button type="button" className={styles.ax} aria-label="Cerrar aviso" onClick={() => setError(null)}>
                <IconClose />
              </button>
            </div>
          )}

          <p className={styles.debit} role="note">
            <IconCard size={17} />
            <span>
              <b>La suscripción es con débito automático en tu tarjeta.</b> Se cobra todos los meses.
            </span>
          </p>
        </section>

        <div className={styles.cards}>
          {planes.map((plan, i) => {
            const planAnterior = planes[i - 1] ?? null
            const esFeat = plan.slug === 'profesional'
            const esPrem = plan.slug === 'premium'
            const isLoading = loading === plan.slug
            const isDim = loading !== null && !isLoading
            const items = modulosNuevosPlan(modulos, plan.slug, planAnterior?.slug ?? null)
            const heading = planAnterior ? `Todo lo de ${planAnterior.nombre}, más:` : 'Incluye:'

            return (
              <article
                key={plan.slug}
                className={[styles.pc, esFeat ? styles.feat : '', esPrem ? styles.prem : '', isDim ? styles.dim : ''].filter(Boolean).join(' ')}
                aria-labelledby={`h-${plan.slug}`}
              >
                {esFeat && (
                  <span className={styles.rib}>
                    <IconRibbon />
                    Más popular
                  </span>
                )}
                <div className={styles.ph}>
                  <span className={styles.pi}><PlanIcon slug={plan.slug} /></span>
                  <div>
                    <h3 id={`h-${plan.slug}`}>{plan.nombre}</h3>
                    <p className={styles.tg}>{PLAN_TAGLINE[plan.slug] ?? ''}</p>
                  </div>
                </div>

                <p className={styles.pr}>
                  <span className={styles.am}>{formatPrecio(plan.precio_mensual)}</span>
                  <span className={styles.pd}>/mes</span>
                </p>

                <button
                  type="button"
                  className={styles.cta}
                  disabled={loading !== null}
                  aria-busy={isLoading}
                  onClick={() => handleElegir(plan.slug, plan.nombre)}
                >
                  {isLoading ? (
                    <>
                      <span className={styles.spin} />
                      Procesando…
                    </>
                  ) : (
                    'Elegir'
                  )}
                </button>

                <p className={styles.lh}>{heading}</p>
                <ul className={styles.ml}>
                  {items.map(({ modulo, limite }) => (
                    <li key={modulo.modulo_id}>
                      <IconCheck />
                      <span>{modulo.nombre}</span>
                      {limite && <span className={styles.lim}>{limite}</span>}
                    </li>
                  ))}
                </ul>
              </article>
            )
          })}
        </div>

        <details className={styles.cmp}>
          <summary>
            Comparar todos los módulos
            <IconChevronDown />
          </summary>
          <div className={styles.tw}>
            <table>
              <thead>
                <tr>
                  <th scope="col"><span className={styles.sr}>Módulo</span></th>
                  {planes.map((plan) => (
                    <th key={plan.slug} scope="col" className={plan.slug === 'profesional' ? styles.profesional : plan.slug === 'premium' ? styles.premium : ''}>
                      {plan.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {modulos.map((m) => (
                  <tr key={m.modulo_id}>
                    <th scope="row">{m.nombre}</th>
                    {planes.map((plan) => {
                      const incluido = m.planes.includes(plan.slug)
                      const limite = incluido ? limiteTexto(m, plan.slug) : null
                      const cls = plan.slug === 'profesional' ? styles.profesional : plan.slug === 'premium' ? styles.premium : ''
                      return (
                        <td key={plan.slug} className={cls}>
                          {!incluido ? (
                            <>
                              <span className={styles.no} aria-hidden="true">—</span>
                              <span className={styles.sr}>No incluido</span>
                            </>
                          ) : limite ? (
                            <span className={styles.lv}>{limite}</span>
                          ) : (
                            <>
                              <IconCheck size={18} />
                              <span className={styles.sr}>Incluido</span>
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </main>

      <footer className={styles.ft}>
        <p>Precios en pesos argentinos. Incluyen IVA.</p>
        <p>¿Tenés dudas? <a href="mailto:hola@klia.com.ar">Escribinos</a></p>
      </footer>
    </div>
  )
}
