'use client'

import { useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import Logo from '@/components/ui/Logo'
import type { ModuloItem, PlanPrecio } from './page'

const CheckoutBrick = dynamic(() => import('@/components/suscripcion/CheckoutBrick'), { ssr: false })

type Periodo = 'mensual' | 'anual'

type SelectedPlan = {
  id: string
  nombre: string
  preferenceId: string
  monto: number
  modalidad: Periodo
}

// Nunca hardcodear precios acá (ver CLAUDE.md) — mensual/anual se resuelven
// en el render a partir del prop `planes`, leído de la tabla `planes` en
// page.tsx. Esto solo guarda la metadata de presentación que la tabla no
// tiene (descripcion es null en la base — copy comercial, color, destacado).
const PLANES_STATIC = [
  {
    id: 'esencial',
    nombre: 'Esencial',
    descripcion: 'Para profesionales que empiezan',
    color: 'border-outline-variant/30',
    btnCls: 'bg-surface-container text-on-surface hover:bg-surface-container-high',
  },
  {
    id: 'profesional',
    nombre: 'Profesional',
    descripcion: 'Para la práctica en crecimiento',
    destacado: true,
    color: 'border-primary',
    btnCls: 'bg-primary text-white hover:bg-primary/90',
  },
  {
    id: 'premium',
    nombre: 'Premium',
    descripcion: 'Para consultorios exigentes',
    color: 'border-purple-400',
    btnCls: 'bg-purple-600 text-white hover:bg-purple-700',
  },
]

function formatPrecio(n: number) {
  return '$' + n.toLocaleString('es-AR')
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4 inline-block mr-1.5" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  )
}

export default function PlanesClient({
  mpPublicKey,
  modulos,
  planes,
}: {
  mpPublicKey: string
  modulos: ModuloItem[]
  planes: PlanPrecio[]
}) {
  const [periodo, setPeriodo] = useState<Periodo>('mensual')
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
        setError('Tu sesión venció. Iniciá sesión de nuevo para continuar con el pago.')
        setSessionExpired(true)
        return
      }
      const data = await res.json()
      if (!res.ok || !data.preference_id) throw new Error(data.error ?? 'Error')
      setSelected({
        id: planId,
        nombre: planNombre,
        preferenceId: data.preference_id,
        monto: data.monto,
        modalidad: periodo,
      })
    } catch {
      setError('No pudimos conectar con Mercado Pago. Intentá nuevamente.')
    } finally {
      setLoading(null)
    }
  }

  if (selected) {
    return (
      <div className="min-h-screen bg-surface-container-lowest">
        <div className="bg-white border-b border-outline-variant/20 px-6 py-4 flex items-center gap-3">
          <Link href="/">
            <Logo className="h-8 w-auto" />
          </Link>
        </div>

        <div className="max-w-xl mx-auto px-4 py-10 space-y-6">
          <button
            onClick={() => setSelected(null)}
            className="flex items-center gap-1.5 text-sm text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            Cambiar plan
          </button>

          <div className="bg-white rounded-2xl border border-outline-variant/20 shadow-sm p-5 flex items-center justify-between">
            <div>
              <p className="font-semibold text-on-surface">Plan {selected.nombre}</p>
              <p className="text-sm text-on-surface-variant capitalize">{selected.modalidad}</p>
            </div>
            <div className="text-right">
              <p className="text-xl font-bold text-on-surface">{formatPrecio(selected.monto)}</p>
              <p className="text-xs text-on-surface-variant">/mes</p>
            </div>
          </div>

          <CheckoutBrick
            preferenceId={selected.preferenceId}
            monto={selected.monto}
            plan={selected.id}
            modalidad={selected.modalidad}
            publicKey={mpPublicKey}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-surface-container-lowest">
      <div className="bg-white border-b border-outline-variant/20 px-6 py-4 flex items-center gap-3">
        <Link href="/">
          <Logo className="h-8 w-auto" />
        </Link>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-12 space-y-10">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold text-on-surface tracking-tight">Elegí tu plan</h1>
          <p className="text-on-surface-variant">Sin contratos. Cancelás cuando quieras.</p>
        </div>

        <div className="flex items-center justify-center">
          <div className="inline-flex bg-surface-container rounded-xl p-1 gap-1">
            <button
              onClick={() => setPeriodo('mensual')}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                periodo === 'mensual'
                  ? 'bg-white shadow-sm text-on-surface'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Mensual
            </button>
            <button
              onClick={() => setPeriodo('anual')}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5 ${
                periodo === 'anual'
                  ? 'bg-white shadow-sm text-on-surface'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Anual
              <span className="text-[10px] font-semibold bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">
                1 mes gratis
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl text-center">
            {error}
            {sessionExpired && (
              <>
                {' '}
                <Link href="/login" className="underline font-semibold">
                  Iniciar sesión
                </Link>
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANES_STATIC.map((plan) => {
            const precioDb = planes.find((p) => p.slug === plan.id)
            if (!precioDb) return null
            const precio = periodo === 'mensual' ? precioDb.precio_mensual : precioDb.precio_anual_mensual
            if (precio == null) return null
            const isLoading = loading === plan.id

            return (
              <div
                key={plan.id}
                className={`relative bg-white rounded-2xl border-2 ${plan.color} shadow-sm flex flex-col`}
              >
                {'destacado' in plan && plan.destacado && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="bg-primary text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                      Más popular
                    </span>
                  </div>
                )}

                <div className="p-6 space-y-1">
                  <p className="font-bold text-lg text-on-surface">{plan.nombre}</p>
                  <p className="text-xs text-on-surface-variant">{plan.descripcion}</p>
                </div>

                <div className="px-6 pb-4">
                  <div className="flex items-end gap-1">
                    <span className="text-3xl font-bold text-on-surface">{formatPrecio(precio)}</span>
                    <span className="text-sm text-on-surface-variant mb-1">/mes</span>
                  </div>
                  {periodo === 'anual' && (
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      Facturado anualmente · {formatPrecio(precio * 12)}/año
                    </p>
                  )}
                </div>

                <div className="px-6 pb-6 flex-1 space-y-2.5">
                  {modulos.map((m) => {
                    const incluido = m.planes.includes(plan.id)
                    return (
                      <div key={m.modulo_id} className="flex items-start gap-2">
                        {incluido ? (
                          <span
                            className="material-symbols-outlined text-primary text-base mt-0.5 shrink-0"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                          >
                            check_circle
                          </span>
                        ) : (
                          <span className="material-symbols-outlined text-outline-variant text-base mt-0.5 shrink-0">
                            cancel
                          </span>
                        )}
                        <span className={`text-sm ${incluido ? 'text-on-surface' : 'text-on-surface-variant line-through'}`}>
                          {m.nombre}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <div className="px-6 pb-6">
                  <button
                    onClick={() => handleElegir(plan.id, plan.nombre)}
                    disabled={loading !== null}
                    className={`w-full py-3 rounded-xl text-sm font-semibold transition-colors ${plan.btnCls} disabled:opacity-70`}
                  >
                    {isLoading ? (
                      <>
                        <Spinner />
                        Procesando…
                      </>
                    ) : (
                      'Elegir'
                    )}
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        <p className="text-center text-xs text-on-surface-variant">
          Precios en pesos argentinos. Incluye IVA.{' '}
          <a href="mailto:hola@klia.ar" className="underline hover:text-on-surface">
            ¿Tenés dudas? Escribinos.
          </a>
        </p>
      </div>
    </div>
  )
}
