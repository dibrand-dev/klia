'use client'

import { useEffect, useId, useRef, useState } from 'react'
import styles from './checkout.module.css'
import { IconAlertTriangle, IconRetry } from './icons'

declare global {
  interface Window {
    MercadoPago: new (key: string, options?: Record<string, unknown>) => {
      bricks: () => {
        create: (
          type: string,
          mountId: string,
          options: Record<string, unknown>,
        ) => Promise<{ unmount: () => void }>
      }
    }
  }
}

interface Props {
  plan: string
  modalidad: string
  monto: number
  payerEmail: string
  publicKey: string
}

type FormDataPayer = { email?: string; identification?: { type?: string; number?: string } }
type CardFormData = { payer?: FormDataPayer; [key: string]: unknown }

// Card Payment Brick (no Payment Brick): va directo a los campos de tarjeta,
// sin selector crédito/débito. Confirmado contra la documentación oficial de
// Mercado Pago (developers.mercadopago.com/.../card-payment-brick):
// - initialization usa `amount` + `payer.email` (no `preferenceId` — eso solo
//   existe en Payment Brick). Un email válido en initialization.payer.email
//   oculta el campo de email del formulario.
// - customization.paymentMethods.{min,max}Installments fuerza una sola cuota
//   sin selector visible.
// - onSubmit recibe formData directo (no { formData } destructurado como en
//   Payment Brick), pero con los mismos campos: token, payment_method_id,
//   issuer_id, installments, payer.{email,identification} — procesar/route.ts
//   no necesita cambios porque ya solo lee formData.token y formData.payer.email.
export default function CheckoutBrick({ plan, modalidad, monto, payerEmail, publicKey }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const brickRef = useRef<{ unmount: () => void } | null>(null)
  const reactId = useId().replace(/[:]/g, '')
  const containerId = `card-payment-brick-${reactId}`

  useEffect(() => {
    let cancelled = false

    async function init() {
      if (!cancelled) setSubmitError(null)

      if (!window.MercadoPago) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = 'https://sdk.mercadopago.com/js/v2'
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('No se pudo cargar el SDK de Mercado Pago'))
          document.head.appendChild(script)
        })
      }

      if (cancelled) return

      const mp = new window.MercadoPago(publicKey, { locale: 'es-AR' })
      const bricks = mp.bricks()

      brickRef.current = await bricks.create('cardPayment', containerId, {
        initialization: {
          amount: monto,
          payer: { email: payerEmail },
        },
        customization: {
          paymentMethods: {
            minInstallments: 1,
            maxInstallments: 1,
          },
          visual: {
            hideFormTitle: true,
            texts: { formSubmit: 'Suscribirme' },
            style: {
              theme: 'default',
              customVariables: {
                baseColor: '#001A48',
                formBackgroundColor: '#FFFFFF',
                borderRadiusMedium: '8px',
                borderRadiusLarge: '12px',
              },
            },
          },
        },
        callbacks: {
          onReady: () => { if (!cancelled) setStatus('ready') },
          onSubmit: async (formData: CardFormData) => {
            if (!cancelled) setSubmitError(null)
            // El email del pagador siempre es el de la sesión — se fuerza acá
            // además de pasarlo en `initialization` para garantizar que llegue
            // a procesar incluso si el Brick lo omitiera.
            const body = {
              ...formData,
              payer: { ...formData.payer, email: payerEmail },
              plan,
              modalidad,
            }
            let backendMessage: string | undefined
            try {
              const res = await fetch('/api/suscripcion/procesar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              })
              const data = await res.json()
              if (!res.ok || data.error) {
                backendMessage = data.error ?? 'No pudimos procesar el pago. Intentá nuevamente.'
                throw new Error(backendMessage)
              }
              window.location.href = '/suscripcion/resultado'
            } catch (err) {
              // Se muestra arriba del formulario sin ocultarlo (no se toca
              // `status`) y se vuelve a tirar para que el Brick rehabilite su
              // botón de pago.
              if (!cancelled) {
                setSubmitError(backendMessage ?? 'No pudimos conectar con Mercado Pago. Verificá tu conexión e intentá de nuevo.')
              }
              throw err
            }
          },
          onError: (error: { type?: string; message?: string }) => {
            if (error?.type === 'critical') {
              if (!cancelled) setStatus('error')
            } else {
              console.error('[CheckoutBrick] error no crítico de Mercado Pago:', error)
            }
          },
        },
      })
    }

    init().catch(() => {
      if (!cancelled) setStatus('error')
    })

    return () => {
      cancelled = true
      brickRef.current?.unmount()
      brickRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, containerId, monto, payerEmail, plan, modalidad, publicKey])

  return (
    <div className={styles.brick}>
      {status === 'loading' && (
        <div className={styles.sklWrap}>
          <div className={styles.ld} role="status" aria-live="polite">
            <span className={styles.spinDark} />
            Cargando el formulario de pago…
          </div>
          <span className={styles.skl} style={{ height: 14, width: '36%' }} />
          <span className={styles.skl} style={{ height: 48, width: '100%' }} />
          <div className={styles.sklTwo}>
            <span className={styles.skl} style={{ height: 48, width: '100%' }} />
            <span className={styles.skl} style={{ height: 48, width: '100%' }} />
          </div>
          <span className={styles.skl} style={{ height: 14, width: '30%' }} />
          <span className={styles.skl} style={{ height: 48, width: '100%' }} />
          <span className={styles.skl} style={{ height: 52, width: '100%' }} />
        </div>
      )}

      {status === 'error' && (
        <div className={styles.berr} role="alert">
          <span className={styles.ai}>
            <IconAlertTriangle size={19} />
          </span>
          <p className={styles.t}>No pudimos conectar con Mercado Pago.</p>
          <p className={styles.s}>Intentá nuevamente.</p>
          <button
            type="button"
            className={`${styles.payBtn} ${styles.out}`}
            onClick={() => { setStatus('loading'); setSubmitError(null); setAttempt((a) => a + 1) }}
          >
            <IconRetry />
            Reintentar
          </button>
        </div>
      )}

      {submitError && status === 'ready' && (
        <div className={styles.subErr} role="alert">
          <span className={styles.subErrIcon}>
            <IconAlertTriangle size={16} />
          </span>
          <p>{submitError}</p>
        </div>
      )}

      <div id={containerId} style={{ display: status === 'ready' ? 'block' : 'none' }} />
    </div>
  )
}
