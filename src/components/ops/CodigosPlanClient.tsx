'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import SlideOver from '@/components/ui/SlideOver'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { cn } from '@/lib/utils'
import type { CodigoPlan } from '@/types/database'
import type { PlanOption } from '@/app/ops/(protected)/codigos-plan/page'

interface Props {
  codigosIniciales: CodigoPlan[]
  planes: PlanOption[]
}

// vence_en se guarda como timestamptz; el form solo pide una fecha (día en que
// deja de poder canjearse), así que se fija siempre a las 23:59:59 de
// Argentina (-03:00) — el mismo código sigue siendo válido durante todo ese
// día calendario.
function fechaAVenceEn(fecha: string): string {
  return `${fecha}T23:59:59-03:00`
}

function venceEnAFecha(venceEn: string | null): string {
  if (!venceEn) return ''
  return venceEn.slice(0, 10)
}

function formatFecha(venceEn: string | null): string {
  if (!venceEn) return '—'
  return new Date(venceEn).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function nombrePlan(planes: PlanOption[], slug: string): string {
  return planes.find((p) => p.slug === slug)?.nombre ?? slug
}

function limitePlanDefault(planes: PlanOption[], slug: string): number | null {
  return planes.find((p) => p.slug === slug)?.limite_pacientes ?? null
}

function formatLimite(limitePropio: number | null, planes: PlanOption[], slug: string): string {
  if (limitePropio != null) return String(limitePropio)
  const limitePlan = limitePlanDefault(planes, slug)
  return limitePlan != null ? `Plan (${limitePlan})` : 'Plan (sin tope)'
}

function CodigoPlanForm({ codigo, planes, open, onClose, onSaved }: {
  codigo: CodigoPlan | null
  planes: PlanOption[]
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [codigoTexto, setCodigoTexto] = useState(codigo?.codigo ?? '')
  const [planSlug, setPlanSlug] = useState(codigo?.plan_slug ?? planes[0]?.slug ?? '')
  const [venceEn, setVenceEn] = useState(venceEnAFecha(codigo?.vence_en ?? null))
  const [usosMaximos, setUsosMaximos] = useState(codigo?.usos_maximos != null ? String(codigo.usos_maximos) : '')
  const [limitePacientes, setLimitePacientes] = useState(codigo?.limite_pacientes != null ? String(codigo.limite_pacientes) : '')
  const [nota, setNota] = useState(codigo?.nota ?? '')
  const [activo, setActivo] = useState(codigo?.activo ?? true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!codigoTexto.trim() || !planSlug || !venceEn) return
    setLoading(true)
    setError(null)

    const body = {
      codigo: codigoTexto.trim(),
      plan_slug: planSlug,
      vence_en: fechaAVenceEn(venceEn),
      usos_maximos: usosMaximos ? Number(usosMaximos) : null,
      limite_pacientes: limitePacientes ? Number(limitePacientes) : null,
      nota: nota || null,
      activo,
    }

    const res = codigo
      ? await fetch(`/api/ops/codigos-plan/${codigo.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      : await fetch('/api/ops/codigos-plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      setError(json.error ?? 'Error al guardar')
      setLoading(false)
      return
    }

    setLoading(false)
    onSaved()
  }

  return (
    <SlideOver open={open} onClose={onClose} title={codigo ? 'Editar código' : 'Nuevo código'}>
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>}

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-[0.05em] text-on-surface-variant mb-1.5">
            Código <span className="text-error">*</span>
          </label>
          <input type="text" value={codigoTexto} onChange={(e) => setCodigoTexto(e.target.value)} required className="input-field" placeholder="Ej: GRATIS2026" />
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-[0.05em] text-on-surface-variant mb-1.5">
            Plan <span className="text-error">*</span>
          </label>
          <select value={planSlug} onChange={(e) => setPlanSlug(e.target.value)} required className="input-field">
            {planes.map((p) => (
              <option key={p.slug} value={p.slug}>{p.nombre}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-[0.05em] text-on-surface-variant mb-1.5">
            Vence <span className="text-error">*</span>
          </label>
          <input type="date" value={venceEn} onChange={(e) => setVenceEn(e.target.value)} required className="input-field" />
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-[0.05em] text-on-surface-variant mb-1.5">Usos máximos (opcional)</label>
          <input type="number" min="1" value={usosMaximos} onChange={(e) => setUsosMaximos(e.target.value)} className="input-field" placeholder="Sin límite" />
          {codigo && (
            <p className="text-[11px] text-on-surface-variant mt-1">Usos actuales: {codigo.usos_actuales}</p>
          )}
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-[0.05em] text-on-surface-variant mb-1.5">Pacientes máx. (opcional)</label>
          <input type="number" min="1" step="1" value={limitePacientes} onChange={(e) => setLimitePacientes(e.target.value)} className="input-field" placeholder="Límite del plan" />
          <p className="text-[11px] text-on-surface-variant mt-1">Vacío usa el límite del plan ({limitePlanDefault(planes, planSlug) ?? 'sin tope'}).</p>
        </div>

        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-[0.05em] text-on-surface-variant mb-1.5">Nota (opcional)</label>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} className="input-field" />
        </div>

        <label className="flex items-center gap-2 text-sm text-on-surface">
          <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
          Código activo
        </label>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 py-3">Cancelar</button>
          <button
            type="submit"
            disabled={loading || !codigoTexto.trim() || !planSlug || !venceEn}
            className={cn('btn-primary flex-1 py-3', (loading || !codigoTexto.trim() || !planSlug || !venceEn) && 'opacity-50 cursor-not-allowed')}
          >
            {loading ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </form>
    </SlideOver>
  )
}

export default function CodigosPlanClient({ codigosIniciales, planes }: Props) {
  const router = useRouter()
  // Sin useState propio: la lista se refresca vía router.refresh() (server
  // component vuelve a fetchear y pasa props nuevas), mismo patrón que
  // ColegiosClient.
  const codigos = codigosIniciales

  const [codigoEditando, setCodigoEditando] = useState<CodigoPlan | null>(null)
  const [creando, setCreando] = useState(false)

  const [codigoEliminando, setCodigoEliminando] = useState<CodigoPlan | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [eliminarError, setEliminarError] = useState<string | null>(null)

  function refetch() {
    setCodigoEditando(null)
    setCreando(false)
    router.refresh()
  }

  function abrirEliminar(cod: CodigoPlan) {
    setCodigoEliminando(cod)
    setEliminarError(null)
  }

  async function confirmarEliminar() {
    if (!codigoEliminando) return
    setEliminando(true)
    setEliminarError(null)
    const res = await fetch(`/api/ops/codigos-plan/${codigoEliminando.id}`, { method: 'DELETE' })
    const data = await res.json().catch(() => ({}))
    setEliminando(false)
    if (!res.ok) {
      setEliminarError(data.error ?? 'No se pudo eliminar el código.')
      return
    }
    setCodigoEliminando(null)
    router.refresh()
  }

  async function desactivarEnLugarDeEliminar() {
    if (!codigoEliminando) return
    setEliminando(true)
    const res = await fetch(`/api/ops/codigos-plan/${codigoEliminando.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activo: false }),
    })
    setEliminando(false)
    if (!res.ok) {
      setEliminarError('No se pudo desactivar el código.')
      return
    }
    setCodigoEliminando(null)
    router.refresh()
  }

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-on-surface">Códigos de plan</h2>
          <button
            onClick={() => setCreando(true)}
            disabled={planes.length === 0}
            className={cn('btn-primary px-4 py-2 flex items-center gap-2', planes.length === 0 && 'opacity-50 cursor-not-allowed')}
          >
            <span className="material-symbols-outlined text-lg">add</span>
            Nuevo código
          </button>
        </div>
        {planes.length === 0 && (
          <p className="text-sm text-on-surface-variant mb-3">No hay planes no públicos configurados (ej. Gratis) para asociar a un código.</p>
        )}
        <div className="bg-white rounded-2xl border border-outline-variant/20 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/20 text-left text-on-surface-variant">
                <th className="px-4 py-3 font-medium">Código</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Vence</th>
                <th className="px-4 py-3 font-medium">Usos</th>
                <th className="px-4 py-3 font-medium">Pacientes máx.</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {codigos.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-on-surface-variant">No hay códigos cargados.</td></tr>
              )}
              {codigos.map((cod) => (
                <tr key={cod.id} className="border-b border-outline-variant/10 last:border-0">
                  <td className="px-4 py-3 font-mono font-medium text-on-surface">
                    {cod.codigo}
                    {cod.nota && <p className="text-[11px] text-on-surface-variant font-sans font-normal mt-0.5">{cod.nota}</p>}
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">{nombrePlan(planes, cod.plan_slug)}</td>
                  <td className="px-4 py-3 text-on-surface-variant">{formatFecha(cod.vence_en)}</td>
                  <td className="px-4 py-3 text-on-surface-variant">
                    {cod.usos_actuales}{cod.usos_maximos != null ? ` / ${cod.usos_maximos}` : ' (sin límite)'}
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">
                    {formatLimite(cod.limite_pacientes, planes, cod.plan_slug)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium', cod.activo ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500')}>
                      {cod.activo ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setCodigoEditando(cod)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-primary hover:bg-primary/5 transition-colors"
                        title="Editar"
                      >
                        <span className="material-symbols-outlined text-base">edit</span>
                      </button>
                      <button
                        onClick={() => abrirEliminar(cod)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Eliminar"
                      >
                        <span className="material-symbols-outlined text-base">delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(creando || codigoEditando) && (
        <CodigoPlanForm
          codigo={codigoEditando}
          planes={planes}
          open={true}
          onClose={() => { setCreando(false); setCodigoEditando(null) }}
          onSaved={refetch}
        />
      )}

      {codigoEliminando && (
        codigoEliminando.usos_actuales > 0 ? (
          <ConfirmDialog
            open={true}
            title={`No se puede eliminar "${codigoEliminando.codigo}"`}
            message={
              eliminarError
                ?? `Este código ya fue usado por ${codigoEliminando.usos_actuales} profesional(es), no se puede eliminar — desactivalo en su lugar.`
            }
            confirmLabel={eliminando ? 'Desactivando...' : 'Desactivar en su lugar'}
            cancelLabel="Cancelar"
            variant="warning"
            onConfirm={desactivarEnLugarDeEliminar}
            onCancel={() => setCodigoEliminando(null)}
          />
        ) : (
          <ConfirmDialog
            open={true}
            title={`Eliminar código "${codigoEliminando.codigo}"`}
            message={eliminarError ?? `¿Confirmás que querés eliminar este código de plan? Esta acción no se puede deshacer.`}
            confirmLabel={eliminando ? 'Eliminando...' : 'Eliminar'}
            cancelLabel="Cancelar"
            variant="danger"
            onConfirm={confirmarEliminar}
            onCancel={() => setCodigoEliminando(null)}
          />
        )
      )}
    </div>
  )
}
