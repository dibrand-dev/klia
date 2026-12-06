'use client'

import { useEffect, useState } from 'react'
import SlideOver from '@/components/ui/SlideOver'
import { createClient } from '@/lib/supabase/client'
import { formatNombreCompleto } from '@/lib/utils'
import { useEffectiveTerapeutaId } from '@/lib/auth/useEffectiveTerapeutaId'
import { desactivarPaciente } from '@/lib/pacientes/desactivar'
import './inactivar-paciente.css'

interface Props {
  open: boolean
  onClose: () => void
  paciente: { id: string; nombre: string; apellido: string }
  onDone: () => void
}

// Compartido entre el menú de 3 puntos de la ficha (PacienteHeader) y el de
// la tarjeta del listado (PacienteCard, en ListaPacientes.tsx) — misma
// confirmación, mismo efecto (desactivarPaciente en src/lib/pacientes/desactivar.ts).
export default function InactivarPacienteSlide({ open, onClose, paciente, onDone }: Props) {
  const { esColaborador } = useEffectiveTerapeutaId()
  const [contando, setContando] = useState(false)
  const [seriesActivas, setSeriesActivas] = useState(0)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setContando(true)
    setSeriesActivas(0)
    const supabase = createClient()
    supabase
      .from('turnos_recurrentes')
      .select('id', { count: 'exact', head: true })
      .eq('paciente_id', paciente.id)
      .eq('activo', true)
      .then(({ count, error: countError }) => {
        if (countError) {
          setError('No se pudieron verificar las series de turnos fijos. Probá de nuevo.')
          setContando(false)
          return
        }
        setSeriesActivas(count ?? 0)
        setContando(false)
      })
  }, [open, paciente.id])

  function handleClose() {
    if (procesando) return
    onClose()
  }

  async function handleConfirmar() {
    setProcesando(true)
    setError(null)
    const supabase = createClient()
    const resultado = await desactivarPaciente(supabase, paciente.id, esColaborador)
    setProcesando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onDone()
  }

  const nombreCompleto = formatNombreCompleto(paciente.nombre, paciente.apellido)

  return (
    <SlideOver
      open={open}
      onClose={handleClose}
      title="Marcar como inactivo"
      width="narrow"
      noPadding
      footer={
        <div className="ip-so-foot">
          <button type="button" className="btn" disabled={procesando} onClick={handleClose}>Cancelar</button>
          <button type="button" className="btn primary" disabled={contando || procesando} onClick={handleConfirmar}>
            {procesando ? 'Procesando…' : 'Confirmar'}
          </button>
        </div>
      }
    >
      <div className="ip-so-body">
        <p>{nombreCompleto} deja de estar en tratamiento. Su ficha y su historial se conservan.</p>

        {!contando && seriesActivas > 0 && (
          <div className="ip-so-warn">
            <p>
              Tiene {seriesActivas === 1 ? '1 serie' : `${seriesActivas} series`} de turnos fijos.{' '}
              {seriesActivas === 1 ? 'Se da' : 'Se dan'} de baja y se borran sus turnos futuros pendientes o confirmados.{' '}
              Los turnos sueltos no se modifican. Los turnos borrados no se recuperan.
            </p>
          </div>
        )}

        <p className="ip-so-note">Podés volver a activarlo desde Editar paciente.</p>

        {error && (
          <div className="ip-so-error" role="alert">{error}</div>
        )}
      </div>
    </SlideOver>
  )
}
