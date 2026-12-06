'use client'

import './paciente-header.css'
import './foto-paciente.css'
import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { parseISO, differenceInYears, format } from 'date-fns'
import { codigoPaciente } from '@/lib/pacientes/codigo'
import { es } from 'date-fns/locale'
import Link from 'next/link'
import { formatNombreCompleto } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import type { Paciente, Turno } from '@/types/database'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import FotoPacienteSlide from '@/components/pacientes/FotoPacienteSlide'
import InactivarPacienteSlide from '@/components/pacientes/InactivarPacienteSlide'
import UnificarFichasSlide from '@/components/pacientes/UnificarFichasSlide'
import { useEffectiveTerapeutaId } from '@/lib/auth/useEffectiveTerapeutaId'

export interface SummaryData {
  sesionesRealizadas: number
  proximaSesion: Turno | null
  tratamientoDesde: string | null
  impagos: number
  montoImpago: number
}

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

const MODALIDAD_LABEL: Record<string, string> = {
  presencial: 'Presencial',
  videollamada: 'Videollamada',
  telefonica: 'Telefónica',
}

export default function PacienteHeader({
  paciente,
  summary,
  turnoRecurrente = null,
  puedeVerCobros = true,
}: {
  paciente: Paciente
  summary: SummaryData
  turnoRecurrente?: { dia_semana: number; hora: string } | null
  /** puedeAcceder('cobros', ...) ya resuelto server-side — oculta el saldo pendiente (plan Gratis). */
  puedeVerCobros?: boolean
}) {
  const router = useRouter()
  const { esColaborador } = useEffectiveTerapeutaId()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [inactivarOpen, setInactivarOpen] = useState(false)
  const [unificarOpen, setUnificarOpen] = useState(false)
  const [fotoOpen, setFotoOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuPos, setMenuPos] = useState<{ align: 'left' | 'right'; maxWidth: number } | null>(null)

  function mostrarToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 2600)
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    if (menuOpen) document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen || !menuRef.current) return
    const rect = menuRef.current.getBoundingClientRect()
    const margen = 16
    // Anclado a la derecha (right:0), el menú crece hacia la izquierda del botón:
    // el espacio disponible es el que hay entre el borde derecho del botón y el borde izquierdo de la pantalla.
    const espacioAnclandoDerecha = rect.right - margen
    // Anclado a la izquierda (left:0), el menú crece hacia la derecha del botón.
    const espacioAnclandoIzquierda = window.innerWidth - rect.left - margen
    const align = espacioAnclandoDerecha >= espacioAnclandoIzquierda ? 'right' : 'left'
    const maxWidth = Math.max(180, align === 'right' ? espacioAnclandoDerecha : espacioAnclandoIzquierda)
    setMenuPos({ align, maxWidth })
  }, [menuOpen])

  const iniciales = `${paciente.nombre[0] ?? ''}${paciente.apellido[0] ?? ''}`.toUpperCase()
  const avatarVersion = paciente.avatar_updated_at ? new Date(paciente.avatar_updated_at).getTime() : 0
  const edad = paciente.fecha_nacimiento
    ? differenceInYears(new Date(), parseISO(paciente.fecha_nacimiento))
    : null

  async function handleEliminar() {
    const supabase = createClient()
    const { error, data } = await supabase.from('pacientes').delete().eq('id', paciente.id).select('id')
    if (error) { alert('Error al eliminar: ' + error.message); return }
    if (!data || data.length === 0) { alert('No se pudo eliminar el paciente. Puede que no tengas permiso para esta acción.'); return }
    router.push('/pacientes')
    router.refresh()
  }

  const proximaSesionLabel = (() => {
    if (!summary.proximaSesion) return null
    const d = parseISO(summary.proximaSesion.fecha_hora)
    return format(d, "EEEE d MMM '·' HH:mm", { locale: es })
  })()

  const cuentaLabel = (() => {
    if (summary.impagos === 0) return '$ 0 · al día'
    const monto = summary.montoImpago
      ? new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(summary.montoImpago)
      : '—'
    return `${monto} · pendiente`
  })()

  const tratamientoDesdeLabel = summary.tratamientoDesde
    ? format(parseISO(summary.tratamientoDesde), 'MMMM yyyy', { locale: es })
    : null

  const frecuenciaLabel = turnoRecurrente
    ? `${DIAS_SEMANA[turnoRecurrente.dia_semana]} ${turnoRecurrente.hora.slice(0, 5)}`
    : paciente.frecuencia_sesiones

  return (
    <>
      {/* Breadcrumb — no forma parte del diseño de patient-hdr (eso pertenece al topbar global,
          fuera de scope de esta fase), se mantiene la navegación existente */}
      <nav className="flex items-center gap-2 text-[11px] font-bold tracking-widest text-slate-400 uppercase mb-2">
        <Link href="/pacientes" className="hover:text-primary transition-colors">
          Pacientes
        </Link>
        <span className="material-symbols-outlined text-[12px]">chevron_right</span>
        <span className="text-primary/60 capitalize">
          {formatNombreCompleto(paciente.nombre, paciente.apellido)}
        </span>
      </nav>

      <header className="patient-hdr">
        <div className="patient-top">
          <div className="av-wrap">
            <button
              type="button"
              className={`avatar pav av-edit${paciente.avatar_path ? ' has-img' : ''}`}
              aria-label={`${paciente.avatar_path ? 'Cambiar' : 'Agregar'} foto de ${formatNombreCompleto(paciente.nombre, paciente.apellido)}`}
              onClick={() => setFotoOpen(true)}
            >
              {paciente.avatar_path ? (
                <img src={`/api/pacientes/${paciente.id}/foto?v=${avatarVersion}`} alt="" />
              ) : (
                <span>{iniciales}</span>
              )}
              <span className="av-ov">
                <svg viewBox="0 0 24 24"><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></svg>
                <span>{paciente.avatar_path ? 'Cambiar' : 'Agregar'}</span>
              </span>
            </button>
            <span className="av-badge">
              <svg viewBox="0 0 24 24"><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></svg>
            </span>
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="patient-id-row">
              <span className="mono">{codigoPaciente(paciente.id)}</span>
              <span className={`pill-status ${paciente.activo ? '' : 'inactivo'}`}>
                <span className="dot" />
                {paciente.activo ? 'En tratamiento' : 'Inactivo'}
              </span>
            </div>

            <h1 className="patient-name">{formatNombreCompleto(paciente.nombre, paciente.apellido)}</h1>

            <div className="patient-meta">
              {(edad !== null || paciente.genero) && (
                <span>
                  <svg className="icn" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
                  {edad !== null ? `${edad} años` : ''}{edad !== null && paciente.genero ? ' · ' : ''}{paciente.genero ?? ''}
                </span>
              )}
              {/* Ubicación omitida en esta fase: `domicilio` es dirección libre completa
                  (ej. "Av. Corrientes 1234, piso 8º, CABA"), no una ciudad corta como pide
                  el chip del diseño — mostrarla acá desbordaría o se vería roto. El dato
                  completo ya está disponible en la tab "Datos personales". */}
              {paciente.obra_social && (
                <span>
                  <svg className="icn" viewBox="0 0 24 24"><path d="M4 6h16v12H4z" /><path d="M4 9h16" /></svg>
                  {paciente.obra_social}{paciente.plan_obra_social ? ` — ${paciente.plan_obra_social}` : ''}
                </span>
              )}
              {frecuenciaLabel && (
                <span>
                  <svg className="icn" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                  {frecuenciaLabel}
                </span>
              )}
            </div>
          </div>

          <div className="patient-actions">
            <div className="more-wrap" ref={menuRef}>
              <button
                className="ph-btn ghost"
                title="Más acciones"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" /></svg>
              </button>
              <div
                className={`ph-menu ${menuOpen ? 'open' : ''}`}
                role="menu"
                style={menuPos ? {
                  left: menuPos.align === 'left' ? 0 : 'auto',
                  right: menuPos.align === 'right' ? 0 : 'auto',
                  maxWidth: menuPos.maxWidth,
                  minWidth: Math.min(220, menuPos.maxWidth),
                } : undefined}
              >
                <button
                  className="ph-menu-item"
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); router.push(`/pacientes/${paciente.id}?edit=1`) }}
                >
                  <svg viewBox="0 0 24 24"><path d="M12 20h9M16 3l5 5-11 11H5v-5z" /></svg>
                  <span>Editar paciente</span>
                </button>
                {!esColaborador && (
                  <button
                    className="ph-menu-item"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); setUnificarOpen(true) }}
                  >
                    <svg viewBox="0 0 24 24"><circle cx="6" cy="5.5" r="2.5" /><circle cx="6" cy="18.5" r="2.5" /><circle cx="18" cy="14" r="2.5" /><path d="M6 8v8M8.2 6.4C13 7 18 8 18 11.5" /></svg>
                    <span>Unificar fichas</span>
                  </button>
                )}
                {paciente.activo && !esColaborador && (
                  <button
                    className="ph-menu-item"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); setInactivarOpen(true) }}
                  >
                    <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" /><path d="M10 13h4" /></svg>
                    <span>Marcar como inactivo</span>
                  </button>
                )}
                {!esColaborador && (
                  <>
                    <div className="ph-menu-sep" />
                    <button
                      className="ph-menu-item danger"
                      role="menuitem"
                      onClick={() => { setMenuOpen(false); setConfirmOpen(true) }}
                    >
                      <svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v7M14 10v7" /></svg>
                      <span>Eliminar paciente</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            <button
              className="ph-btn"
              onClick={() => window.dispatchEvent(new CustomEvent('openNuevoTurno', { detail: { pacienteId: paciente.id } }))}
            >
              <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
              Nueva sesión
            </button>
            <button
              className="ph-btn primary"
              onClick={() => window.dispatchEvent(new CustomEvent('openNuevaNotaClinica', { detail: { pacienteId: paciente.id, modo: 'texto' } }))}
            >
              <svg viewBox="0 0 24 24"><path d="M4 4h12l4 4v12H4z" /><path d="M8 4v6h8" /><path d="M8 15h8M8 18h5" /></svg>
              Nota clínica
            </button>
          </div>
        </div>

        <div className="summary-strip">
          <div className="sum-cell">
            <div className="sum-k">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 5h16v14H4z" /><path d="M4 9h16M8 5v14" /></svg>
              Motivo de consulta
            </div>
            <div className="sum-v">{paciente.motivo_consulta || '—'}</div>
            {/* TODO: no existe un campo de "derivado por" en el modelo de paciente actual */}
          </div>

          <div className="sum-cell">
            <div className="sum-k">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              En tratamiento desde
            </div>
            <div className="sum-v">
              {tratamientoDesdeLabel ? <span className="capitalize">{tratamientoDesdeLabel}</span> : '—'}
            </div>
            {summary.sesionesRealizadas > 0 && (
              <div className="sum-sub">{summary.sesionesRealizadas} sesiones realizadas</div>
            )}
          </div>

          <div className="sum-cell">
            <div className="sum-k">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 2v4M16 2v4M3 10h18" /><rect x="3" y="4" width="18" height="18" rx="2" /></svg>
              Próxima sesión
            </div>
            <div className="sum-v capitalize">{proximaSesionLabel || 'Sin turno próximo'}</div>
            {summary.proximaSesion && (
              <div className="sum-sub">{MODALIDAD_LABEL[summary.proximaSesion.modalidad] ?? summary.proximaSesion.modalidad}</div>
            )}
          </div>

          {puedeVerCobros && (
            <div className="sum-cell">
              <div className="sum-k">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 10h18M5 6h14l1 14H4L5 6z" /></svg>
                Estado de cuenta
              </div>
              <div className="sum-v">{cuentaLabel}</div>
              {/* TODO: no hay un dato de "último pago" fácilmente disponible acá — requeriría una query extra a `cobros` */}
            </div>
          )}
        </div>
      </header>

      <ConfirmDialog
        open={confirmOpen}
        title="Eliminar paciente"
        message="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="danger"
        onConfirm={() => { setConfirmOpen(false); handleEliminar() }}
        onCancel={() => setConfirmOpen(false)}
      />

      <InactivarPacienteSlide
        open={inactivarOpen}
        onClose={() => setInactivarOpen(false)}
        paciente={paciente}
        onDone={() => {
          setInactivarOpen(false)
          router.refresh()
        }}
      />

      <UnificarFichasSlide
        open={unificarOpen}
        onClose={() => setUnificarOpen(false)}
        paciente={paciente}
        onDone={(quedaId) => {
          setUnificarOpen(false)
          if (quedaId !== paciente.id) {
            router.push(`/pacientes/${quedaId}`)
          } else {
            router.refresh()
          }
        }}
      />

      <FotoPacienteSlide
        open={fotoOpen}
        onClose={() => setFotoOpen(false)}
        pacienteId={paciente.id}
        pacienteNombreCompleto={formatNombreCompleto(paciente.nombre, paciente.apellido)}
        pacientePrimerNombre={paciente.nombre}
        iniciales={iniciales}
        avatarPath={paciente.avatar_path}
        avatarUpdatedAt={paciente.avatar_updated_at}
        avatarOrigen={paciente.avatar_origen}
        onSaved={() => {
          setFotoOpen(false)
          router.refresh()
          mostrarToast(`Foto guardada. ${paciente.nombre} la ve en su portal.`)
        }}
        onRemoved={() => {
          setFotoOpen(false)
          router.refresh()
          mostrarToast('Foto quitada.')
        }}
      />

      {toast && <div className={`fp-toast${toast ? ' show' : ''}`}>{toast}</div>}
    </>
  )
}
