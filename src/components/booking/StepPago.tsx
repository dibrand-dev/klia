'use client'

import { useEffect, useRef, useState } from 'react'
import type { ProfileData, SedePublica } from '@/app/p/[slug]/page'
import type { ConfirmacionData } from './BookingClient'
import { getTerminologia } from '@/hooks/useTerminologia'

declare global {
  interface Window {
    MercadoPago: new (key: string, options?: Record<string, unknown>) => {
      bricks: () => {
        create: (
          type: string,
          mountId: string,
          options: Record<string, unknown>
        ) => Promise<{ unmount: () => void }>
      }
    }
  }
}

interface DatosForm {
  nombre: string
  apellido: string
  email: string
  telefono: string
  dni: string
  fechaNacimiento: string
  coberturaId: string
  whatsappOptIn: boolean
}

type TipoResuelto = {
  duracion: number
  precio: number | null
  moneda: string
  nombre: string
}

interface Props {
  profile: ProfileData
  tipo: string
  tipoTurnoId: string | null
  tipoResuelto: TipoResuelto
  fecha: string
  hora: string
  modalidad: string
  datosForm: DatosForm
  onConfirmacion: (conf: ConfirmacionData) => void
  onBack: () => void
  onErrPago: () => void
  onErrSlot: () => void
  sede?: SedePublica | null
}

interface CrearResponse {
  hash: string
  preference_id: string | null
  monto: number
  mp_public_key: string | null
  confirmado?: boolean
  turno_id?: string
  error?: string
}

const TIPO_LABELS: Record<string, string> = {
  sesion: 'Sesión',
  entrevista: 'Entrevista inicial',
}

function formatFecha(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    // Intl devuelve todo en minúsculas ("martes, 15 de diciembre") — se
    // capitaliza solo la primera letra, nunca por palabra: text-transform:
    // capitalize (CSS) capitalizaría también la preposición "de".
    .replace(/^\w/, c => c.toUpperCase())
}

// ─── BookingCheckoutBrick ─────────────────────────────────────────────────────

interface BrickProps {
  preferenceId: string
  monto: number
  publicKey: string
  hash: string
  onSuccess: (data: ConfirmacionData) => void
  onError: () => void
}

function BookingCheckoutBrick({
  preferenceId,
  monto,
  publicKey,
  hash,
  onSuccess,
  onError,
}: BrickProps) {
  const [ready, setReady] = useState(false)
  const [brickError, setBrickError] = useState<string | null>(null)
  const brickRef = useRef<{ unmount: () => void } | null>(null)
  const mountId = 'booking-brick-container'

  useEffect(() => {
    let cancelled = false

    async function init() {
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

      brickRef.current = await bricks.create('payment', mountId, {
        initialization: {
          amount: monto,
          preferenceId,
        },
        customization: {
          paymentMethods: {
            creditCard: 'all',
            debitCard: 'all',
            mercadoPago: ['wallet_purchase'],
          },
          visual: {
            style: { customVariables: { borderRadius: '12px' } },
          },
        },
        callbacks: {
          onReady: () => {
            if (!cancelled) setReady(true)
          },
          onSubmit: async ({
            formData,
          }: {
            selectedPaymentMethod: string
            formData: Record<string, unknown>
          }) => {
            const res = await fetch('/api/booking/confirmar', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ hash, formData: { ...formData } }),
            })
            const data = await res.json()
            if (!res.ok || data.error) {
              throw new Error('pago_rechazado')
            }
            if (!cancelled) {
              onSuccess(data as ConfirmacionData)
            }
          },
          onError: (err: { message: string }) => {
            if (!cancelled) {
              setBrickError(err.message ?? 'Error en el formulario de pago')
              onError()
            }
          },
        },
      })
    }

    init().catch((err: Error) => {
      if (!cancelled) {
        setBrickError(err.message ?? 'Error al cargar el checkout')
        setReady(true)
      }
    })

    return () => {
      cancelled = true
      brickRef.current?.unmount()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferenceId, monto, publicKey, hash])

  return (
    <div>
      {!ready && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '48px 0',
        }}>
          <div className="bk-spinner" />
        </div>
      )}
      {brickError && (
        <div style={{
          background: '#FEE2E2',
          border: '1px solid #FECACA',
          color: '#991B1B',
          fontSize: 13,
          padding: '12px 16px',
          borderRadius: 10,
          marginBottom: 12,
        }}>
          {brickError}
        </div>
      )}
      <div id={mountId} />
    </div>
  )
}

// ─── TransferenciaBancaria ─────────────────────────────────────────────────────

function TransferenciaBancaria({ banco, alias, titular }: { banco: string; alias: string; titular: string }) {
  const [copiado, setCopiado] = useState(false)

  async function copiarAlias() {
    try {
      await navigator.clipboard.writeText(alias)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      // clipboard no disponible — no rompe el flujo
    }
  }

  return (
    <div style={{
      background: '#fff',
      borderRadius: 16,
      border: '1px solid #E7E9EE',
      padding: '20px',
      marginBottom: 14,
      boxShadow: '0 1px 0 rgba(16,24,40,.02), 0 1px 2px rgba(16,24,40,.04)',
    }}>
      <p style={{
        margin: '0 0 16px',
        fontSize: 11,
        fontWeight: 700,
        color: '#8A93A1',
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
      }}>
        Transferencia bancaria
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 12.5, color: '#5B6472' }}>Banco</span>
          <span style={{ fontSize: 13.5, fontWeight: 600, color: '#0B1220', textAlign: 'right' }}>{banco}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12.5, color: '#5B6472' }}>Alias</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#0B1220', textAlign: 'right' }}>{alias}</span>
            <button
              type="button"
              onClick={copiarAlias}
              title="Copiar alias"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 28, height: 28, borderRadius: 7,
                border: '1px solid #E7E9EE', background: copiado ? '#EFF4FF' : '#fff',
                cursor: 'pointer', flexShrink: 0,
              }}
            >
              {copiado ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1e40af" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5B6472" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              )}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 12.5, color: '#5B6472' }}>Titular</span>
          <span style={{ fontSize: 13.5, fontWeight: 600, color: '#0B1220', textAlign: 'right' }}>{titular}</span>
        </div>
      </div>
    </div>
  )
}

// ─── StepPago ────────────────────────────────────────────────────────────────

export default function StepPago({
  profile,
  tipo,
  tipoTurnoId,
  tipoResuelto,
  fecha,
  hora,
  modalidad,
  datosForm,
  onConfirmacion,
  onBack,
  onErrPago,
  onErrSlot,
  sede,
}: Props) {
  const t = getTerminologia(profile.terminologia)
  const [creating, setCreating] = useState(true)
  const [createError, setCreateError] = useState<string | null>(null)
  const [reserva, setReserva] = useState<CrearResponse | null>(null)
  const [medio, setMedio] = useState<'mp' | 'transferencia' | null>(null)
  const [mpData, setMpData] = useState<{ preference_id: string; mp_public_key: string } | null>(null)
  const [mpLoading, setMpLoading] = useState(false)
  const [mpError, setMpError] = useState<string | null>(null)
  const [confirmandoTransferencia, setConfirmandoTransferencia] = useState(false)
  const [transferenciaError, setTransferenciaError] = useState<string | null>(null)

  const tieneTransferencia = !!(profile.transferencia_banco && profile.transferencia_alias && profile.transferencia_titular)

  async function seleccionarMP() {
    setMedio('mp')
    if (mpData || mpLoading || !reserva) return
    setMpLoading(true)
    setMpError(null)
    try {
      const res = await fetch('/api/booking/mp-preferencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hash: reserva.hash }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setMpError(data.error ?? 'No se pudo iniciar el pago con Mercado Pago. Intentá nuevamente.')
        setMpLoading(false)
        return
      }
      setMpData(data as { preference_id: string; mp_public_key: string })
      setMpLoading(false)
    } catch {
      setMpError('Error de conexión. Intentá nuevamente.')
      setMpLoading(false)
    }
  }

  async function confirmarTransferencia() {
    if (!reserva) return
    setConfirmandoTransferencia(true)
    setTransferenciaError(null)
    try {
      const res = await fetch('/api/booking/confirmar-transferencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hash: reserva.hash }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setTransferenciaError(data.error ?? 'No se pudo confirmar el turno. Intentá nuevamente.')
        setConfirmandoTransferencia(false)
        return
      }
      onConfirmacion(data as ConfirmacionData)
    } catch {
      setTransferenciaError('Error de conexión. Intentá nuevamente.')
      setConfirmandoTransferencia(false)
    }
  }

  const duracion = tipoResuelto.duracion
  const tipoLabel = tipoTurnoId ? tipoResuelto.nombre : (tipo === 'sesion' ? t.Sesion : (TIPO_LABELS[tipo] ?? tipo))

  const fechaFmt = formatFecha(fecha)
  const sym = tipoResuelto.moneda === 'USD' ? 'US$' : tipoResuelto.moneda === 'EUR' ? '€' : '$'

  useEffect(() => {
    let cancelled = false

    async function crearReserva() {
      try {
        const res = await fetch('/api/booking/crear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: profile.booking_slug,
            fecha,
            hora,
            tipo,
            modalidad,
            nombre: datosForm.nombre,
            apellido: datosForm.apellido,
            email: datosForm.email,
            telefono: datosForm.telefono || undefined,
            dni: datosForm.dni || undefined,
            fecha_nacimiento: datosForm.fechaNacimiento || undefined,
            cobertura_id: datosForm.coberturaId,
            whatsapp_opt_in: datosForm.whatsappOptIn,
            sede_id: sede?.id ?? undefined,
            tipo_turno_id: tipoTurnoId ?? undefined,
          }),
        })

        const data = await res.json()

        if (cancelled) return

        if (data.error === 'slot_taken') {
          onErrSlot()
          return
        }

        if (data.error === 'limite_pacientes_alcanzado') {
          setCreateError(data.mensaje ?? 'El profesional alcanzó el límite de pacientes de su plan. Por favor, contactalo directamente para coordinar tu turno.')
          setCreating(false)
          return
        }

        if (!res.ok || data.error) {
          setCreateError('No se pudo crear la reserva. Intentá nuevamente.')
          setCreating(false)
          return
        }

        // Free booking confirmed immediately
        if (data.confirmado) {
          onConfirmacion({
            turno_id: data.turno_id ?? '',
            mp_payment_id: null,
            fecha_fmt: fechaFmt,
            hora,
            duracion,
            monto: 0,
            moneda: tipoResuelto.moneda,
            referencia: data.hash ?? '',
            medio_pago: 'sin_costo',
            google_event_id: data.google_event_id ?? null,
            meet_link: data.meet_link ?? null,
          })
          return
        }

        setReserva(data)
        setCreating(false)
      } catch {
        if (!cancelled) {
          setCreateError('Error de conexión. Por favor intentá nuevamente.')
          setCreating(false)
        }
      }
    }

    crearReserva()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (creating) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 20px',
        gap: 16,
      }}>
        <div className="bk-spinner" />
        <p style={{ margin: 0, fontSize: 14, color: '#5B6472' }}>Preparando tu reserva…</p>
      </div>
    )
  }

  if (createError) {
    return (
      <div style={{
        background: '#fff',
        borderRadius: 16,
        border: '1px solid #E7E9EE',
        padding: '48px 32px',
        textAlign: 'center',
        boxShadow: '0 1px 0 rgba(16,24,40,.02), 0 1px 2px rgba(16,24,40,.04)',
      }}>
        <div style={{
          width: 56, height: 56, borderRadius: 28,
          background: '#FEE2E2',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 16px', fontSize: 24,
        }}>⚠️</div>
        <h3 style={{ margin: '0 0 10px', fontSize: 17, fontWeight: 700, color: '#0B1220' }}>
          Algo salió mal
        </h3>
        <p style={{ margin: '0 0 24px', fontSize: 14, color: '#5B6472', lineHeight: 1.6 }}>
          {createError}
        </p>
        <button
          onClick={onBack}
          style={{
            background: '#001a48',
            color: '#fff',
            border: 'none',
            borderRadius: 10,
            padding: '13px 24px',
            fontSize: 14.5,
            fontWeight: 600,
            cursor: 'pointer',
            fontFamily: 'Inter, system-ui, sans-serif',
            boxShadow: '0 6px 18px rgba(0,45,114,0.25)',
          }}
        >
          Volver atrás
        </button>
      </div>
    )
  }

  if (!reserva) return null

  return (
    <div>
      <p style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: '#0B1220', letterSpacing: '-0.015em' }}>
        Completá el pago
      </p>

      {/* Summary */}
      <div style={{
        background: '#EFF4FF',
        borderRadius: 16,
        border: '1px solid #BFDBFE',
        padding: '16px 18px',
        marginBottom: 14,
      }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0B1220' }}>
          {datosForm.nombre} {datosForm.apellido}
        </p>
        <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#5B6472' }}>
          {tipoLabel} con {profile.nombre} {profile.apellido}
        </p>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: '#5B6472' }}>
          <span>{fechaFmt}</span>
          {' · '}{hora} hs
        </p>
        {reserva.monto > 0 && (
          <div style={{ margin: '8px 0 0', display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontSize: 12, color: '#5B6472', fontWeight: 500 }}>A pagar</span>
            <span style={{ fontSize: 18, fontWeight: 700, color: '#1e40af', marginLeft: 4 }}>
              {sym}{reserva.monto.toLocaleString('es-AR')}
            </span>
            <span style={{ fontSize: 12, color: '#8A93A1' }}>{tipoResuelto.moneda}</span>
          </div>
        )}
      </div>

      {/* Selección de medio de pago */}
      <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: '#0B1220' }}>
        Elegí cómo pagar
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
        {tieneTransferencia && (
          <button
            onClick={() => setMedio('transferencia')}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              textAlign: 'left', width: '100%',
              background: medio === 'transferencia' ? '#F4F7FF' : '#F6F7F9',
              border: medio === 'transferencia' ? '2px solid #002d72' : '2px solid transparent',
              boxShadow: medio === 'transferencia' ? '0 0 0 3px rgba(0,45,114,0.12)' : 'none',
              borderRadius: 14, padding: '14px 16px', cursor: 'pointer',
              fontFamily: 'Inter, system-ui, sans-serif', transition: 'all 0.15s',
            }}
          >
            <span style={{
              width: 36, height: 36, borderRadius: 10, flexShrink: 0,
              background: '#fff', border: '1px solid #E7E9EE',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#0B1220" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="7" y1="14" x2="13" y2="14"/></svg>
            </span>
            <span>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: '#0B1220' }}>Transferencia bancaria</span>
              <span style={{ display: 'block', fontSize: 12, color: '#5B6472', marginTop: 1 }}>Pagás por afuera, el profesional registra el pago</span>
            </span>
          </button>
        )}
        {profile.mp_conectado && (
          <button
            onClick={seleccionarMP}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              textAlign: 'left', width: '100%',
              background: medio === 'mp' ? '#F4F7FF' : '#F6F7F9',
              border: medio === 'mp' ? '2px solid #002d72' : '2px solid transparent',
              boxShadow: medio === 'mp' ? '0 0 0 3px rgba(0,45,114,0.12)' : 'none',
              borderRadius: 14, padding: '14px 16px', cursor: 'pointer',
              fontFamily: 'Inter, system-ui, sans-serif', transition: 'all 0.15s',
            }}
          >
            <span style={{
              width: 36, height: 36, borderRadius: 10, flexShrink: 0,
              background: '#fff', border: '1px solid #E7E9EE',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#0B1220" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            </span>
            <span>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: '#0B1220' }}>Mercado Pago</span>
              <span style={{ display: 'block', fontSize: 12, color: '#5B6472', marginTop: 1 }}>Tarjeta, dinero en cuenta y más</span>
            </span>
          </button>
        )}
      </div>

      {/* Panel de Transferencia */}
      {medio === 'transferencia' && tieneTransferencia && (
        <>
          <TransferenciaBancaria
            banco={profile.transferencia_banco!}
            alias={profile.transferencia_alias!}
            titular={profile.transferencia_titular!}
          />
          {transferenciaError && (
            <div style={{
              background: '#FEE2E2', border: '1px solid #FECACA', color: '#991B1B',
              fontSize: 13, padding: '12px 16px', borderRadius: 10, marginBottom: 12,
            }}>
              {transferenciaError}
            </div>
          )}
          <button
            onClick={confirmarTransferencia}
            disabled={confirmandoTransferencia}
            style={{
              width: '100%',
              background: confirmandoTransferencia ? '#E7E9EE' : 'linear-gradient(135deg, #001a48, #002d72)',
              color: confirmandoTransferencia ? '#AEB5C0' : '#fff',
              border: 'none', borderRadius: 10, padding: '13px 18px',
              fontSize: 14.5, fontWeight: 600,
              cursor: confirmandoTransferencia ? 'not-allowed' : 'pointer',
              fontFamily: 'Inter, system-ui, sans-serif',
              boxShadow: confirmandoTransferencia ? 'none' : '0 6px 18px rgba(0,45,114,0.25)',
              marginBottom: 14,
            }}
          >
            {confirmandoTransferencia ? 'Confirmando...' : 'Confirmar turno'}
          </button>
        </>
      )}

      {/* Panel de Mercado Pago */}
      {medio === 'mp' && (
        <>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            background: '#F6F7F9', borderRadius: 100, padding: '10px 14px',
            marginBottom: 14, fontSize: 12, color: '#5B6472',
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
            <span>Pago seguro procesado por <strong>Mercado Pago</strong></span>
          </div>

          <div style={{
            background: '#fff',
            borderRadius: 16,
            border: '1px solid #E7E9EE',
            padding: '20px',
            marginBottom: 14,
            boxShadow: '0 1px 0 rgba(16,24,40,.02), 0 1px 2px rgba(16,24,40,.04)',
          }}>
            <p style={{
              margin: '0 0 16px',
              fontSize: 11,
              fontWeight: 700,
              color: '#8A93A1',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
            }}>
              Datos de pago
            </p>
            {mpLoading && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 0' }}>
                <div className="bk-spinner" />
              </div>
            )}
            {mpError && (
              <div style={{
                background: '#FEE2E2', border: '1px solid #FECACA', color: '#991B1B',
                fontSize: 13, padding: '12px 16px', borderRadius: 10,
              }}>
                {mpError}
              </div>
            )}
            {mpData && (
              <BookingCheckoutBrick
                preferenceId={mpData.preference_id}
                monto={reserva.monto}
                publicKey={mpData.mp_public_key}
                hash={reserva.hash}
                onSuccess={onConfirmacion}
                onError={onErrPago}
              />
            )}
          </div>
        </>
      )}

      {/* Back button */}
      <button
        onClick={onBack}
        style={{
          width: '100%',
          background: 'transparent',
          color: '#5B6472',
          border: 'none',
          borderRadius: 10,
          padding: '11px 12px',
          fontSize: 13.5,
          fontWeight: 500,
          cursor: 'pointer',
          fontFamily: 'Inter, system-ui, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          marginTop: 4,
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
        Volver y editar datos
      </button>
    </div>
  )
}
