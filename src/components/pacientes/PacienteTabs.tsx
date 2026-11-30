'use client'

import './paciente-tabs.css'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { ESPECIALIDADES_SALUD_MENTAL } from '@/lib/especialidades'

export type PacienteTabKey = 'resumen' | 'datos' | 'historial' | 'informes' | 'facturacion' | 'interconsultas' | 'archivos' | 'admision' | 'composicion' | 'plan-alimentario' | 'habitos' | 'refraccion' | 'registro'

interface TabDef {
  key: PacienteTabKey
  label: string
  badge?: number
}

export default function PacienteTabs({
  pacienteId,
  active,
  historialCount,
  tieneDrive = false,
  especialidad,
  esColaborador = false,
  puedeUsarPortal = false,
  antropometriaActiva = false,
  puedeVerCobros = true,
  puedeVerInformes = true,
}: {
  pacienteId: string
  active: PacienteTabKey
  historialCount?: number
  tieneDrive?: boolean
  especialidad?: string | null
  esColaborador?: boolean
  puedeUsarPortal?: boolean
  /** antropometria_activa del profesional efectivo, ya resuelto server-side (profiles.antropometria_activa ?? especialidad === 'Nutrición'). Solo gatea la solapa Antropometría — Plan Alimentario y Hábitos siguen dependiendo únicamente de showComposicion. */
  antropometriaActiva?: boolean
  /** puedeAcceder('cobros', ...) ya resuelto server-side — oculta la solapa Facturación (plan Gratis). */
  puedeVerCobros?: boolean
  /** puedeAcceder('informes', ...) ya resuelto server-side — oculta la solapa Informes (plan Gratis). */
  puedeVerInformes?: boolean
}) {
  const router = useRouter()
  const showAdmision = ESPECIALIDADES_SALUD_MENTAL.includes(especialidad ?? '')
  const showComposicion = especialidad === 'Nutrición'
  const showAntropometria = antropometriaActiva
  const showRefraccion = especialidad === 'Oftalmología'
  // A diferencia de Antropometría/Plan Alimentario/Hábitos (solo por
  // especialidad), Registro también depende del plan — puedeUsarPortal ya
  // viene resuelto desde el server (mismo terapeuta efectivo que ve la
  // colaboradora, sin chequeo propio acá).
  const showRegistro = especialidad === 'Nutrición' && puedeUsarPortal

  const tabs: TabDef[] = [
    { key: 'resumen', label: 'Resumen' },
    { key: 'datos', label: 'Información' },
    ...(!esColaborador ? [{ key: 'historial' as PacienteTabKey, label: 'Historial', badge: historialCount }] : []),
    ...(puedeVerInformes ? [{ key: 'informes' as PacienteTabKey, label: 'Informes' }] : []),
    ...(tieneDrive ? [{ key: 'archivos' as PacienteTabKey, label: 'Archivos' }] : []),
    ...(showAdmision ? [{ key: 'admision' as PacienteTabKey, label: 'Admisión' }] : []),
    ...(showAntropometria ? [{ key: 'composicion' as PacienteTabKey, label: 'Antropometría' }] : []),
    ...(showComposicion ? [{ key: 'plan-alimentario' as PacienteTabKey, label: 'Plan Alimentario' }] : []),
    ...(showComposicion ? [{ key: 'habitos' as PacienteTabKey, label: 'Hábitos' }] : []),
    ...(showRegistro ? [{ key: 'registro' as PacienteTabKey, label: 'Registro' }] : []),
    ...(showRefraccion ? [{ key: 'refraccion' as PacienteTabKey, label: 'Refracción' }] : []),
    ...(puedeVerCobros ? [{ key: 'facturacion' as PacienteTabKey, label: 'Facturación' }] : []),
    { key: 'interconsultas', label: 'Interconsultas' },
  ]

  return (
    <div className="tabs">
      {tabs.map((tab) => {
        const isActive = tab.key === active
        const href =
          tab.key === 'resumen' ? `/pacientes/${pacienteId}`
          : tab.key === 'datos' ? `/pacientes/${pacienteId}?tab=datos`
          : tab.key === 'historial' ? `/pacientes/${pacienteId}/historial`
          : tab.key === 'informes' ? `/pacientes/${pacienteId}?tab=informes`
          : tab.key === 'archivos' ? `/pacientes/${pacienteId}?tab=archivos`
          : tab.key === 'admision' ? `/pacientes/${pacienteId}?tab=admision`
          : tab.key === 'composicion' ? `/pacientes/${pacienteId}?tab=composicion`
          : tab.key === 'plan-alimentario' ? `/pacientes/${pacienteId}?tab=plan-alimentario`
          : tab.key === 'habitos' ? `/pacientes/${pacienteId}?tab=habitos`
          : tab.key === 'refraccion' ? `/pacientes/${pacienteId}?tab=refraccion`
          : tab.key === 'facturacion' ? `/pacientes/${pacienteId}?tab=facturacion`
          : tab.key === 'registro' ? `/pacientes/${pacienteId}?tab=registro`
          : `/pacientes/${pacienteId}?tab=interconsultas`

        return (
          <Link
            key={tab.key}
            href={href}
            onClick={() => router.refresh()}
            className={cn('tab', isActive && 'active')}
          >
            {tab.label}
            {tab.badge !== undefined && tab.badge > 0 && (
              <span className="badge">{tab.badge}</span>
            )}
          </Link>
        )
      })}
    </div>
  )
}
