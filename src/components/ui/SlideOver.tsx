'use client'

import { useEffect } from 'react'
import { cn } from '@/lib/utils'
import { ocultarBurbujaChat, mostrarBurbujaChat } from '@/lib/zoho-salesiq'

interface SlideOverProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  subtitleCapitalize?: boolean
  children: React.ReactNode
  width?: 'narrow' | 'compact' | 'sm' | 'md' | 'lg' | 'xl' | 'nota' | '560'
  header?: React.ReactNode
  footer?: React.ReactNode
  noPadding?: boolean
}

const WIDTH_MAP = {
  narrow: 'sm:max-w-[480px]',
  compact: 'sm:max-w-[470px]',
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-[760px]',
  nota: 'sm:max-w-[620px]',
  '560': 'sm:max-w-[560px]',
}

export default function SlideOver({
  open, onClose, title, subtitle, subtitleCapitalize = true, children, width = 'md', header, footer, noPadding,
}: SlideOverProps) {
  useEffect(() => {
    if (!open) return
    function handler(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  // Mientras el slide está abierto, la burbuja de chat de Zoho SalesIQ no
  // debe tapar el footer — se oculta al abrir y vuelve a mostrarse al
  // cerrar o desmontar (contador en zoho-salesiq.ts para slides apilados).
  useEffect(() => {
    if (!open) return
    ocultarBurbujaChat()
    return () => mostrarBurbujaChat()
  }, [open])

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 bg-black/40 z-[55] transition-opacity duration-300',
          open ? 'opacity-100' : 'opacity-0 pointer-events-none',
        )}
        onClick={onClose}
      />

      <div
        className={cn(
          // z-[60], no z-50: antes empataba con el FAB "+" y el BottomNav de
          // AppShell.tsx (ambos z-50), y el orden en el DOM hacía que esos
          // quedaran pintados arriba del panel en mobile. Por encima de 50 e
          // igual para los dos (mismo motivo en el backdrop, arriba) pero
          // por debajo de ConfirmDialog.tsx (z-[65]), que tiene que verse
          // siempre aunque se abra desde dentro de un SlideOver.
          'fixed inset-y-0 right-0 z-[60] flex flex-col bg-white w-full transition-transform duration-300',
          width === 'nota' || width === '560' ? 'shadow-[var(--shadow-lg)]' : 'shadow-xl',
          WIDTH_MAP[width],
          open ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        {header ?? (
          <div className="flex items-start justify-between px-6 py-5 border-b border-gray-200 flex-shrink-0">
            <div className="min-w-0 pr-4">
              <h2 className="text-lg font-semibold text-gray-900 truncate">{title}</h2>
              {subtitle && (
                <p className={cn('text-sm text-gray-500 mt-0.5 truncate', subtitleCapitalize && 'capitalize')}>{subtitle}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="flex-shrink-0 p-1 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto', noPadding ? '' : 'p-6')}>
          {children}
        </div>

        {footer && (
          <div className="flex-shrink-0">{footer}</div>
        )}
      </div>
    </>
  )
}
