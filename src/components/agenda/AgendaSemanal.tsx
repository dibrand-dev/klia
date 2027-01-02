'use client'

import { useState, useCallback, useEffect, useRef, Suspense } from 'react'
import {
  startOfWeek, endOfWeek, eachDayOfInterval,
  addWeeks, subWeeks, addMonths, subMonths,
  startOfMonth, endOfMonth,
  format, isSameDay, isToday, parseISO, isBefore, isAfter,
} from 'date-fns'
import { es } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import {
  cn, ESTADO_TURNO_COLORS, ESTADO_TURNO_DOT,
  formatNombreCompleto,
} from '@/lib/utils'
import type { Turno, Paciente, Entrevista } from '@/types/database'
import type { TipoTurnoConSedes, SedeAgendaTurno } from '@/lib/agenda/datosAgendaTurno'
import SlideOver from '@/components/ui/SlideOver'
import NuevoTurnoPageForm from './NuevoTurnoPageForm'
import TurnoDetalleModal from './TurnoDetalleModal'
import EntrevistaDetalleModal from './EntrevistaDetalleModal'
import VistaDia from './VistaDia'
import VistaMes from './VistaMes'
import AgendaScopeToggle from './AgendaScopeToggle'
import AgendaLeyendaSedes from './AgendaLeyendaSedes'
import SedeFiltroBar from './SedeFiltroBar'
import { useEffectiveTerapeutaId } from '@/lib/auth/useEffectiveTerapeutaId'
import { resolverNombresPacientesColaborador } from '@/lib/auth/pacientesColaborador'
import { calcularLayoutTurnos } from '@/lib/agenda/calcularLayoutTurnos'
import { leerPreferenciaAgenda, guardarPreferenciaAgenda, abreviaturasUnicas, type AgendaScope } from '@/lib/agenda/sedeAgenda'
import type { Sucursal } from '@/types/database'

const DEFAULT_HORA_INICIO = 7
const DEFAULT_HORA_FIN = 21

type GoogleEventSerialized = {
  id: string
  titulo: string
  inicio: string
  fin: string
}

type GoogleDayEventSerialized = {
  id: string
  titulo: string
  fecha: string
}

interface FeriadosConfig {
  nacionales: boolean
  provinciales: boolean
  provincia: string | null
}

type HorarioDiaAgenda = { activo: boolean; inicio: number; fin: number }
const DIAS_KEY_AGD = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']

interface AgendaSemanalProps {
  turnosIniciales: Turno[]
  pacientes: Paciente[]
  terapeutaId: string
  googleConnected?: boolean
  googleEventsIniciales?: GoogleEventSerialized[]
  googleEventsDiaCompletosIniciales?: GoogleDayEventSerialized[]
  entrevistasIniciales?: Entrevista[]
  horaInicio?: number
  horaFin?: number
  mpConectado?: boolean
  feriadosConfig?: FeriadosConfig
  terminologia?: 'sesion' | 'consulta'
  horariosPorDia?: Record<string, HorarioDiaAgenda>
  tiposTurno?: TipoTurnoConSedes[]
  tiposTurnoHabilitado?: boolean
  sedesParaTurno?: SedeAgendaTurno[]
}

function getTopOffset(fechaHora: string, horaInicio: number) {
  const d = parseISO(fechaHora)
  return ((d.getHours() - horaInicio) * 60 + d.getMinutes()) * (64 / 60)
}

function getHeight(min: number) {
  return min * (64 / 60)
}

export default function AgendaSemanal({
  turnosIniciales, pacientes, terapeutaId, googleConnected = false, googleEventsIniciales = [], googleEventsDiaCompletosIniciales = [], entrevistasIniciales = [],
  horaInicio: horaInicioP, horaFin: horaFinP, mpConectado = false, feriadosConfig, terminologia, horariosPorDia, tiposTurno = [], tiposTurnoHabilitado = false, sedesParaTurno = [],
}: AgendaSemanalProps) {
  const { esColaborador } = useEffectiveTerapeutaId()
  const [mapaNombres, setMapaNombres] = useState<Map<string, { nombre: string; apellido: string }>>(new Map())
  const hi = horaInicioP ?? DEFAULT_HORA_INICIO
  const hf = horaFinP ?? DEFAULT_HORA_FIN
  const HORAS = Array.from({ length: hf - hi + 1 }, (_, i) => hi + i)
  const [vista, setVista] = useState<'dia' | 'semana' | 'mes'>('semana')
  const [semanaActual, setSemanaActual] = useState(new Date())
  const [diaActual, setDiaActual] = useState(new Date())
  const [mesActual, setMesActual] = useState(new Date())
  const [turnos, setTurnos] = useState<Turno[]>(turnosIniciales)
  const [googleEvents, setGoogleEvents] = useState<GoogleEventSerialized[]>(googleEventsIniciales)
  const [googleEventsDiaCompleto, setGoogleEventsDiaCompleto] = useState<GoogleDayEventSerialized[]>(googleEventsDiaCompletosIniciales)
  const [entrevistas, setEntrevistas] = useState<Entrevista[]>(entrevistasIniciales)
  const [nuevoFecha, setNuevoFecha] = useState<Date>(new Date())
  const [nuevoOpen, setNuevoOpen] = useState(false)
  // Cambia en cada apertura para que el formulario arranque limpio, aunque la fecha se repita.
  const [aperturasNuevo, setAperturasNuevo] = useState(0)
  const [turnoSeleccionado, setTurnoSeleccionado] = useState<Turno | null>(null)
  const [entrevistaSeleccionada, setEntrevistaSeleccionada] = useState<Entrevista | null>(null)
  const [feriados, setFeriados] = useState<{ dia: number; mes: number; motivo: string }[]>([])
  function abrirNuevoTurno(fecha: Date) {
    setNuevoFecha(fecha)
    setNuevoOpen(true)
    setAperturasNuevo((n) => n + 1)
  }

  // ── Sedes (agenda multi-sede) ──────────────────────────────────────────
  // Con 1 sola sede activa (o ninguna) el resto del componente se comporta
  // exactamente como antes: multiSede queda en false y no se monta ningún
  // elemento nuevo (toggle, leyenda, filtro, columnas, banda de traslado).
  const [sedesActivas, setSedesActivas] = useState<Sucursal[]>([])
  const prefInicial = leerPreferenciaAgenda()
  const [agendaScope, setAgendaScope] = useState<AgendaScope>(prefInicial.scope)
  const [sedeSeleccionadaId, setSedeSeleccionadaId] = useState<string | null>(prefInicial.sedeId)
  const multiSede = sedesActivas.length > 1
  // Siglas únicas por profesional — evita colisiones tipo "Consultorio
  // principal" / "Consultorio Palermo" (ambas "CP" con la regla simple).
  const abrevsSedes = abreviaturasUnicas(sedesActivas)

  useEffect(() => {
    fetch('/api/sedes')
      .then(r => r.json())
      .then((data: { sedes?: Sucursal[] }) => {
        const activas = (data.sedes ?? []).filter(s => s.activo)
        setSedesActivas(activas)
        setSedeSeleccionadaId(prev => (prev && activas.some(s => s.id === prev)) ? prev : (activas[0]?.id ?? null))
      })
      .catch(() => {})
  }, [])

  function cambiarAgendaScope(scope: AgendaScope) {
    setAgendaScope(scope)
    guardarPreferenciaAgenda(scope, sedeSeleccionadaId)
  }
  function cambiarSedeSeleccionada(id: string) {
    setSedeSeleccionadaId(id)
    guardarPreferenciaAgenda(agendaScope, id)
  }

  const inicioSemana = startOfWeek(semanaActual, { weekStartsOn: 1 })
  const finSemana = endOfWeek(semanaActual, { weekStartsOn: 1 })
  const dias = eachDayOfInterval({ start: inicioSemana, end: finSemana })

  useEffect(() => {
    if (window.innerWidth < 768) setVista('dia')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!feriadosConfig?.nacionales && !feriadosConfig?.provinciales) return
    const anio = semanaActual.getFullYear()
    const params = new URLSearchParams({ anio: String(anio) })
    if (feriadosConfig.provinciales && feriadosConfig.provincia) {
      params.set('provincia', feriadosConfig.provincia)
    }
    fetch(`/api/feriados?${params}`)
      .then(r => r.json())
      .then(data => setFeriados(data.feriados ?? []))
      .catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feriadosConfig?.nacionales, feriadosConfig?.provinciales, feriadosConfig?.provincia])

  useEffect(() => {
    if (esColaborador) {
      const supabase = createClient()
      resolverNombresPacientesColaborador(supabase, esColaborador).then(setMapaNombres)
    }
  }, [esColaborador])

  function conNombres(data: unknown[]): Turno[] {
    if (!esColaborador) return data as unknown as Turno[]
    return (data as any[]).map((t) => ({
      ...t,
      paciente: mapaNombres.get(t.paciente_id)
        ? { ...(t.paciente ?? {}), ...mapaNombres.get(t.paciente_id) }
        : t.paciente,
    })) as unknown as Turno[]
  }

  const googleCacheRef = useRef<{ desde: Date; hasta: Date } | null>(null)

  useEffect(() => {
    if (googleConnected) {
      const desde = new Date()
      desde.setMonth(desde.getMonth() - 3)
      desde.setHours(0, 0, 0, 0)
      const hasta = new Date()
      hasta.setMonth(hasta.getMonth() + 3)
      hasta.setHours(23, 59, 59, 999)
      googleCacheRef.current = { desde, hasta }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const fetchSemana = useCallback(async (refDate: Date) => {
    const inicio = startOfWeek(refDate, { weekStartsOn: 1 })
    const fin = endOfWeek(refDate, { weekStartsOn: 1 })
    const inicioStr = format(inicio, 'yyyy-MM-dd')
    const finStr = format(fin, 'yyyy-MM-dd')
    const supabase = createClient()
    const turnosPromise = supabase
      .from('turnos')
      .select('*, paciente:pacientes(*)')
      .eq('terapeuta_id', terapeutaId)
      .gte('fecha_hora', inicio.toISOString())
      .lte('fecha_hora', fin.toISOString())
      .order('fecha_hora')
    const entrevistasPromise = supabase
      .from('entrevistas')
      .select('*')
      .eq('terapeuta_id', terapeutaId)
      .gte('fecha', inicioStr)
      .lte('fecha', finStr)
      .neq('estado', 'cancelada')

    // Solo llama a la API de Google si la semana está fuera del caché cargado al inicio
    const dentroDelCache = googleCacheRef.current
      ? inicio >= googleCacheRef.current.desde && fin <= googleCacheRef.current.hasta
      : false
    const googlePromise = googleConnected && !dentroDelCache
      ? fetch(`/api/google-calendar/events?start=${inicio.toISOString()}&end=${fin.toISOString()}`)
          .then((r) => r.json() as Promise<{ eventosConHora: GoogleEventSerialized[]; eventosDiaCompleto: GoogleDayEventSerialized[] }>)
          .catch(() => ({ eventosConHora: [] as GoogleEventSerialized[], eventosDiaCompleto: [] as GoogleDayEventSerialized[] }))
      : Promise.resolve(null)

    const [{ data }, { data: entrevistasData }, gDataNueva] = await Promise.all([turnosPromise, entrevistasPromise, googlePromise])
    if (data) setTurnos(conNombres(data))
    if (entrevistasData) setEntrevistas(entrevistasData as Entrevista[])
    if (gDataNueva) {
      setGoogleEvents((prev) => {
        const ids = new Set(prev.map((e) => e.id))
        return [...prev, ...gDataNueva.eventosConHora.filter((e) => !ids.has(e.id))]
      })
      setGoogleEventsDiaCompleto((prev) => {
        const ids = new Set(prev.map((e) => e.id))
        return [...prev, ...gDataNueva.eventosDiaCompleto.filter((e) => !ids.has(e.id))]
      })
    }
  }, [terapeutaId, googleConnected, esColaborador, mapaNombres])

  const fetchMes = useCallback(async (refDate: Date) => {
    const inicioMes = startOfMonth(refDate)
    const finMes = endOfMonth(refDate)
    const inicioGrid = startOfWeek(inicioMes, { weekStartsOn: 1 })
    const finGrid = endOfWeek(finMes, { weekStartsOn: 1 })
    const inicioStr = format(inicioGrid, 'yyyy-MM-dd')
    const finStr = format(finGrid, 'yyyy-MM-dd')
    const supabase = createClient()
    const [{ data }, { data: entrevistasData }] = await Promise.all([
      supabase
        .from('turnos')
        .select('*, paciente:pacientes(*)')
        .eq('terapeuta_id', terapeutaId)
        .gte('fecha_hora', inicioGrid.toISOString())
        .lte('fecha_hora', finGrid.toISOString())
        .order('fecha_hora'),
      supabase
        .from('entrevistas')
        .select('*')
        .eq('terapeuta_id', terapeutaId)
        .gte('fecha', inicioStr)
        .lte('fecha', finStr)
        .neq('estado', 'cancelada'),
    ])
    if (data) {
      const dataConNombres = conNombres(data)
      setTurnos((prev) => {
        const ids = new Set(dataConNombres.map((t) => t.id))
        return [...prev.filter((t) => !ids.has(t.id)), ...dataConNombres]
      })
    }
    if (entrevistasData) {
      setEntrevistas((prev) => {
        const ids = new Set((entrevistasData as Entrevista[]).map((e) => e.id))
        return [...prev.filter((e) => !ids.has(e.id)), ...(entrevistasData as Entrevista[])]
      })
    }
  }, [terapeutaId, esColaborador, mapaNombres])

  // router.refresh() entrega props nuevas pero no reinicia los useState: se
  // vuelve a consultar el período visible. No se copian las props al estado
  // porque el servidor solo trae la semana actual.
  const turnosInicialesRef = useRef(turnosIniciales)
  useEffect(() => {
    if (turnosInicialesRef.current === turnosIniciales) return
    turnosInicialesRef.current = turnosIniciales
    if (vista === 'mes') fetchMes(mesActual)
    else fetchSemana(vista === 'dia' ? diaActual : semanaActual)
  // Solo cuando llegan props nuevas, no al navegar (eso ya consulta aparte).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnosIniciales])

  function navegarSemana(dir: 1 | -1) {
    const nueva = dir === 1 ? addWeeks(semanaActual, 1) : subWeeks(semanaActual, 1)
    setSemanaActual(nueva)
    fetchSemana(nueva)
  }

  function navegarMes(dir: 1 | -1) {
    const nuevo = dir === 1 ? addMonths(mesActual, 1) : subMonths(mesActual, 1)
    setMesActual(nuevo)
    fetchMes(nuevo)
  }

  function handleDiaChange(d: Date) {
    const prevInicio = startOfWeek(diaActual, { weekStartsOn: 1 })
    const newInicio = startOfWeek(d, { weekStartsOn: 1 })
    setDiaActual(d)
    if (!isSameDay(prevInicio, newInicio)) {
      setSemanaActual(d)
      fetchSemana(d)
    }
  }

  function handleVista(v: 'dia' | 'semana' | 'mes') {
    setVista(v)
    if (v === 'mes') fetchMes(mesActual)
    else if (v === 'semana') fetchSemana(semanaActual)
  }

  function irAHoy() {
    const hoy = new Date()
    setSemanaActual(hoy)
    setDiaActual(hoy)
    setMesActual(hoy)
    if (vista === 'mes') fetchMes(hoy)
    else fetchSemana(hoy)
  }

  function getTurnosDelDia(dia: Date) {
    return turnos
      .filter((t) => isSameDay(parseISO(t.fecha_hora), dia))
      .sort((a, b) => new Date(a.fecha_hora).getTime() - new Date(b.fecha_hora).getTime())
  }

  function actualizarTurno(turnoActualizado: Turno) {
    setTurnos((prev) => prev.map((t) => t.id === turnoActualizado.id ? turnoActualizado : t))
    setTurnoSeleccionado(turnoActualizado)
  }

  // Deuda técnica reconocida: a diferencia de onEliminarFuturos, la escritura a
  // Supabase para el cambio de serie ocurre dentro de TurnoDetalleModal, no acá.
  // Este callback solo mantiene sincronizado el useState local con lo que el
  // modal ya escribió en DB. Consolidar con el patrón de onEliminarFuturos
  // (padre dueño de la escritura) queda pendiente para una revisión futura.
  function onSerieActualizada(turnosNuevos: Turno[], turnosBorradosIds: string[], eventIdsBorrados: string[] = []) {
    setTurnos((prev) => [
      ...prev.filter((t) => !turnosBorradosIds.includes(t.id)),
      ...turnosNuevos,
    ])
    // Mismo motivo que en onEliminar/onEliminarFuturos: sacar del caché local
    // los eventos de GCal que la serie recreada ya no usa.
    if (eventIdsBorrados.length > 0) {
      setGoogleEvents((prev) => prev.filter((e) => !eventIdsBorrados.includes(e.id)))
      setGoogleEventsDiaCompleto((prev) => prev.filter((e) => !eventIdsBorrados.includes(e.id)))
    }
  }

  const turnosSemana = turnos.filter((t) => {
    const f = parseISO(t.fecha_hora)
    return !isBefore(f, inicioSemana) && !isAfter(f, finSemana)
  })

  const showAllDayRow = googleEventsDiaCompleto.some((e) =>
    dias.some((dia) => isSameDay(parseISO(e.fecha + 'T12:00:00'), dia))
  )

  // ─── Columna de turnos reutilizable ──────────────────────────
  function ColumnaHoras({ dia, onCeldaClick }: { dia: Date; onCeldaClick: (f: Date) => void }) {
    const filtrandoPorSede = multiSede && agendaScope === 'sede' && !!sedeSeleccionadaId
    const listaTodos = getTurnosDelDia(dia)
    const lista = filtrandoPorSede ? listaTodos.filter(t => t.sucursal_id === sedeSeleccionadaId) : listaTodos
    const gEventsDia = googleEvents.filter((e) => {
      if (!isSameDay(new Date(e.inicio), dia)) return false
      const inicio = new Date(e.inicio)
      const fin = new Date(e.fin)
      const inicioH = inicio.getHours() + inicio.getMinutes() / 60
      const finH = fin.getHours() + fin.getMinutes() / 60
      return inicioH < hf && finH > hi
    })
    // Las entrevistas no tienen sucursal_id — al filtrar por sede no se puede
    // saber a cuál pertenecen, así que se excluyen de esa vista (igual que en
    // VistaDia con 5+ sedes).
    const entrevistasDia = filtrandoPorSede ? [] : entrevistas.filter(
      (e) => isSameDay(parseISO(e.fecha + 'T12:00:00'), dia) && e.estado !== 'cancelada'
    )
    const layoutTurnos = calcularLayoutTurnos([
      ...lista.map((t) => {
        const d = parseISO(t.fecha_hora)
        return { id: t.id, inicio: d.getHours() * 60 + d.getMinutes(), duracion: t.duracion_min ?? 50 }
      }),
      ...entrevistasDia.map((e) => {
        const [h, m] = e.hora.slice(0, 5).split(':').map(Number)
        return { id: e.id, inicio: h * 60 + m, duracion: e.duracion ?? 50 }
      }),
    ])
    return (
      <div className="flex-1 relative">
        {HORAS.map((hora) => (
          <div
            key={hora}
            className="h-16 border-b border-gray-100 hover:bg-primary-fixed/20 cursor-pointer transition-colors"
            onClick={() => {
              const f = new Date(dia)
              f.setHours(hora, 0, 0, 0)
              onCeldaClick(f)
            }}
          />
        ))}
        {/* Eventos de Google Calendar */}
        {gEventsDia.map((ev) => {
          const inicio = new Date(ev.inicio)
          const fin = new Date(ev.fin)
          const inicioH = Math.max(inicio.getHours() + inicio.getMinutes() / 60, hi)
          const finH = Math.min(fin.getHours() + fin.getMinutes() / 60, hf)
          const top = (inicioH - hi) * 64
          const height = Math.max((finH - inicioH) * 64, 20)
          return (
            <div
              key={ev.id}
              className="absolute left-0.5 right-0.5 rounded-md px-2 py-1 text-xs overflow-hidden pointer-events-none border border-dashed border-gray-400 bg-gray-100/80"
              style={{ top: `${top}px`, height: `${height}px` }}
              title={`Google Calendar: ${ev.titulo}`}
            >
              <span className="text-gray-500 truncate block font-medium">{ev.titulo}</span>
            </div>
          )
        })}
        {/* Entrevistas */}
        {entrevistasDia.map((entrevista) => {
          const fechaHora = `${entrevista.fecha}T${entrevista.hora.slice(0, 5)}:00`
          const top = getTopOffset(fechaHora, hi)
          const height = Math.max(getHeight(entrevista.duracion), 28)
          const { columna, totalColumnas } = layoutTurnos.get(entrevista.id) ?? { columna: 0, totalColumnas: 1 }
          const anchoPct = 100 / totalColumnas
          return (
            <div
              key={entrevista.id}
              className="absolute rounded-md px-2 py-1 cursor-pointer border text-xs bg-amber-100 border-amber-400 text-amber-900 hover:shadow-md transition-shadow overflow-hidden"
              style={{
                top: `${top}px`,
                height: `${height}px`,
                left: `calc(${anchoPct * columna}% + 2px)`,
                width: `calc(${anchoPct}% - 4px)`,
              }}
              onClick={(e) => { e.stopPropagation(); setEntrevistaSeleccionada(entrevista) }}
            >
              <div className="flex items-center gap-1 font-semibold truncate">
                <span className="w-4 h-4 rounded-full bg-amber-400 text-amber-900 text-[9px] font-bold flex items-center justify-center flex-shrink-0">E</span>
                <span className="truncate flex-1">{entrevista.apellido}, {entrevista.nombre}</span>
              </div>
              {height > 40 && (
                <div className="opacity-80 truncate mt-0.5">
                  {entrevista.hora.slice(0, 5)} · {entrevista.duracion} min
                </div>
              )}
            </div>
          )
        })}
        {lista.map((turno) => {
          const top = getTopOffset(turno.fecha_hora, hi)
          const height = Math.max(getHeight(turno.duracion_min), 28)
          const p = turno.paciente
          const { columna, totalColumnas } = layoutTurnos.get(turno.id) ?? { columna: 0, totalColumnas: 1 }
          const anchoPct = 100 / totalColumnas
          const sedeTurno = multiSede && !filtrandoPorSede ? sedesActivas.find(s => s.id === turno.sucursal_id) : undefined
          return (
            <div
              key={turno.id}
              className={cn(
                'absolute rounded-md px-2 py-1 cursor-pointer border text-xs',
                'hover:shadow-md transition-shadow overflow-hidden',
                ESTADO_TURNO_COLORS[turno.estado],
                turno.es_sobreturno && 'border-l-2 border-l-amber-500'
              )}
              style={{
                top: `${top}px`,
                height: `${height}px`,
                left: `calc(${anchoPct * columna}% + 2px)`,
                width: `calc(${anchoPct}% - 4px)`,
                ...(sedeTurno && !turno.es_sobreturno ? { borderLeftColor: sedeTurno.color, borderLeftWidth: 3 } : {}),
              }}
              onClick={(e) => { e.stopPropagation(); setTurnoSeleccionado(turno) }}
            >
              <div className="flex items-center gap-1 font-semibold truncate">
                <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', ESTADO_TURNO_DOT[turno.estado])} />
                <span className="truncate flex-1">
                  {p ? formatNombreCompleto(p.nombre, p.apellido) : 'Paciente'}
                </span>
                {sedeTurno && (
                  <span
                    className="flex-shrink-0 font-mono text-[8.5px] font-medium tracking-wide px-1 rounded"
                    style={{ background: sedeTurno.color + '20', color: sedeTurno.color }}
                  >
                    {abrevsSedes[sedeTurno.id]}
                  </span>
                )}
                {turno.es_sobreturno && (
                  <span className="flex-shrink-0 text-[10px] opacity-70 leading-none" title="Sobreturno">⚠</span>
                )}
                {turno.serie_recurrente_id && (
                  <span className="flex-shrink-0 text-[10px] opacity-60 leading-none" title="Turno fijo — serie recurrente">↻</span>
                )}
                {turno.pagado && (
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 flex-shrink-0" title="Pagado" />
                )}
              </div>
              {height > 40 && (
                <div className="opacity-80 truncate mt-0.5">
                  {format(parseISO(turno.fecha_hora), 'HH:mm')} · {turno.duracion_min} min
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  function ViewSelector() {
    return (
      <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden text-xs">
        {(['dia', 'semana', 'mes'] as const).map((v) => (
          <button
            key={v}
            onClick={() => handleVista(v)}
            className={cn(
              'px-3 py-1.5 font-medium border-r border-gray-200 last:border-r-0 transition-colors',
              vista === v ? 'bg-primary text-white' : 'text-gray-600 hover:bg-gray-50'
            )}
          >
            {v === 'dia' ? 'Día' : v === 'semana' ? 'Semana' : 'Mes'}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* ══ Vista Día ══ */}
      {vista === 'dia' && (
        <VistaDia
          dia={diaActual}
          turnos={turnos}
          entrevistas={entrevistas}
          googleEvents={googleEvents}
          onDiaChange={handleDiaChange}
          onNuevoTurno={abrirNuevoTurno}
          onTurnoClick={setTurnoSeleccionado}
          onEntrevistaClick={setEntrevistaSeleccionada}
          vistaSelector={<ViewSelector />}
          horaInicio={hi}
          horaFin={hf}
          sedes={sedesActivas}
          scope={agendaScope}
          sedeSeleccionadaId={sedeSeleccionadaId}
          onScopeChange={cambiarAgendaScope}
          onSedeChange={cambiarSedeSeleccionada}
          tiposTurno={tiposTurno}
        />
      )}

      {/* ══ Vista Semana ══ */}
      {vista === 'semana' && (
        <div className="flex flex-col h-full">
          <div className="bg-white border-b border-gray-200 px-4 md:px-6 py-4 flex items-center justify-between sticky top-0 z-10">
            <div className="flex items-center gap-2 md:gap-4">
              <span className="text-lg md:text-xl font-semibold text-gray-900 capitalize">
                {format(inicioSemana, "d 'de' MMMM", { locale: es })}
                {' — '}
                {format(finSemana, "d 'de' MMMM yyyy", { locale: es })}
              </span>
            </div>
            <div className="flex items-center gap-2 md:gap-3">
              <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden">
                <button onClick={() => navegarSemana(-1)} className="px-2 md:px-3 py-2 hover:bg-gray-50 text-gray-600">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button onClick={irAHoy} className="px-2 md:px-3 py-2 text-xs md:text-sm font-medium text-gray-700 hover:bg-gray-50 border-x border-gray-200">
                  Hoy
                </button>
                <button onClick={() => navegarSemana(1)} className="px-2 md:px-3 py-2 hover:bg-gray-50 text-gray-600">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
              <button onClick={() => abrirNuevoTurno(new Date())} className="btn-primary flex items-center gap-1 md:gap-2 px-3 py-2 text-sm">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                <span className="hidden sm:inline">Nuevo turno</span>
              </button>
            </div>
          </div>

          <div className="bg-white border-b border-gray-200 px-4 md:px-6 py-2 flex items-center justify-between gap-4 text-xs text-gray-500 flex-wrap">
            <div className="flex items-center gap-2">
              <ViewSelector />
              {multiSede && <AgendaScopeToggle scope={agendaScope} onChange={cambiarAgendaScope} />}
            </div>
            <div className="flex items-center gap-4 md:gap-6 overflow-x-auto">
              <span><strong className="text-gray-700">{turnosSemana.length}</strong> {turnosSemana.length === 1 ? 'turno' : 'turnos'} esta semana</span>
              <span><strong className="text-green-600">{turnosSemana.filter(t => t.estado === 'realizado').length}</strong> realizados</span>
              <span><strong className="text-yellow-600">{turnosSemana.filter(t => ['pendiente', 'confirmado'].includes(t.estado)).length}</strong> pendientes</span>
              <span className="hidden md:inline"><strong className="text-red-500">{turnosSemana.filter(t => ['cancelado', 'no_asistio'].includes(t.estado)).length}</strong> cancelados/ausentes</span>
            </div>
          </div>

          {multiSede && (
            <div className="bg-white border-b border-gray-100 px-4 md:px-6">
              <AgendaLeyendaSedes
                sedes={sedesActivas}
                conteos={Object.fromEntries(sedesActivas.map(s => [s.id, turnosSemana.filter(t => t.sucursal_id === s.id).length]))}
              />
            </div>
          )}

          {multiSede && agendaScope === 'sede' && sedeSeleccionadaId && (
            <div className="bg-white border-b border-gray-100 px-4 md:px-6 py-2">
              <SedeFiltroBar
                sedes={sedesActivas}
                sedeSeleccionadaId={sedeSeleccionadaId}
                onCambiar={cambiarSedeSeleccionada}
                total={turnosSemana.filter(t => t.sucursal_id === sedeSeleccionadaId).length}
                totalSinFiltrar={turnosSemana.length}
                onVerTodas={() => cambiarAgendaScope('todas')}
                etiquetaPeriodo="de la semana"
              />
            </div>
          )}

          <div className="flex-1 overflow-auto">
            <div className="flex min-w-[600px]">
              <div className="w-12 md:w-16 flex-shrink-0 bg-white border-r border-gray-200 sticky left-0 z-10">
                <div className="h-14 border-b border-gray-200" />
                {showAllDayRow && <div className="h-8 border-b border-gray-100" />}
                {HORAS.map((hora) => (
                  <div key={hora} className="h-16 border-b border-gray-100 flex items-start justify-end pr-1.5 md:pr-2 pt-1">
                    <span className="text-[11px] md:text-xs text-gray-400 font-medium">{hora}:00</span>
                  </div>
                ))}
              </div>
              {dias.map((dia) => {
                const esHoy = isToday(dia)
                const dayAllDayEvents = showAllDayRow
                  ? googleEventsDiaCompleto.filter((e) => isSameDay(parseISO(e.fecha + 'T12:00:00'), dia))
                  : []
                const feriadoDelDia = feriados.find(f => f.dia === dia.getDate() && f.mes === dia.getMonth() + 1)
                const esNoLaboral = horariosPorDia ? !horariosPorDia[DIAS_KEY_AGD[dia.getDay()]]?.activo : false
                return (
                  <div key={dia.toISOString()} className={cn('flex-1 min-w-0 border-r border-gray-200 last:border-r-0', esNoLaboral && 'bg-gray-50')}>
                    <div className={cn(
                      'h-14 border-b border-gray-200 flex flex-col items-center justify-center sticky top-0 z-10',
                      esHoy ? 'bg-primary-fixed/20' : esNoLaboral ? 'bg-gray-50' : 'bg-white'
                    )}>
                      <span className={cn('text-[10px] md:text-xs font-medium uppercase tracking-wider', esHoy ? 'text-primary' : 'text-gray-500')}>
                        {format(dia, 'EEE', { locale: es })}
                      </span>
                      <span className={cn(
                        'text-base md:text-lg font-semibold mt-0.5',
                        esHoy ? 'w-7 h-7 md:w-8 md:h-8 bg-primary text-white rounded-full flex items-center justify-center text-sm' : 'text-gray-900'
                      )}>
                        {format(dia, 'd')}
                      </span>
                      {feriadoDelDia && (
                        <span
                          className="text-[9px] px-1 py-px rounded-full leading-tight"
                          style={{ background: '#FEF3C7', color: '#92400E' }}
                          title={feriadoDelDia.motivo}
                        >
                          Feriado
                        </span>
                      )}
                    </div>
                    {showAllDayRow && (
                      <div className="h-8 border-b border-gray-100 flex items-center gap-1 px-1 overflow-hidden">
                        {dayAllDayEvents.slice(0, 2).map((ev) => (
                          <span key={ev.id} className="text-xs bg-gray-100 text-gray-500 rounded px-2 py-0.5 truncate">
                            {ev.titulo}
                          </span>
                        ))}
                        {dayAllDayEvents.length > 2 && (
                          <span className="text-xs text-gray-400 flex-shrink-0">+{dayAllDayEvents.length - 2}</span>
                        )}
                      </div>
                    )}
                    <ColumnaHoras dia={dia} onCeldaClick={abrirNuevoTurno} />
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ══ Vista Mes ══ */}
      {vista === 'mes' && (
        <VistaMes
          mes={mesActual}
          turnos={turnos}
          entrevistas={entrevistas}
          googleEvents={googleEvents}
          onMesChange={(m) => { setMesActual(m); fetchMes(m) }}
          onDiaClick={(d) => { setDiaActual(d); setVista('dia') }}
          onNuevoTurno={abrirNuevoTurno}
          vistaSelector={<ViewSelector />}
        />
      )}

      {/* ══ Slide-overs compartidos ══ */}
      <SlideOver
        open={nuevoOpen}
        onClose={() => setNuevoOpen(false)}
        title="Nuevo turno"
        width="compact"
        subtitle={(() => {
          const s = format(nuevoFecha, "EEEE d 'de' MMMM", { locale: es })
          return s.charAt(0).toUpperCase() + s.slice(1)
        })()}
        subtitleCapitalize={false}
      >
        <Suspense fallback={null}>
          <NuevoTurnoPageForm
            key={aperturasNuevo}
            pacientes={pacientes}
            terapeutaId={terapeutaId}
            fechaInicial={nuevoFecha}
            mpConectado={mpConectado}
            terminologia={terminologia}
            tiposTurno={tiposTurno}
            tiposTurnoHabilitado={tiposTurnoHabilitado}
            sedesParaTurno={sedesParaTurno}
            onCreado={(t) => { setTurnos((prev) => [...prev, t]); setNuevoOpen(false) }}
            onEntrevistaCreada={(e) => { setEntrevistas((prev) => [...prev, e]); setNuevoOpen(false) }}
            onClose={() => setNuevoOpen(false)}
          />
        </Suspense>
      </SlideOver>

      {entrevistaSeleccionada && (
        <EntrevistaDetalleModal
          entrevista={entrevistaSeleccionada}
          onClose={() => setEntrevistaSeleccionada(null)}
          onEntrevistaActualizada={(updated) => {
            setEntrevistas((prev) => prev.map((e) => e.id === updated.id ? updated : e))
            setEntrevistaSeleccionada(updated.estado === 'cancelada' ? null : updated)
          }}
          onEliminar={async (id) => {
            fetch('/api/google-calendar/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ entrevista_id: id, action: 'delete' }),
            }).catch(() => {})
            const supabase = createClient()
            await supabase.from('entrevistas').delete().eq('id', id)
            setEntrevistas((prev) => prev.filter((e) => e.id !== id))
            setEntrevistaSeleccionada(null)
          }}
        />
      )}

      {turnoSeleccionado && (
        <TurnoDetalleModal
          turno={turnoSeleccionado}
          onClose={() => setTurnoSeleccionado(null)}
          onTurnoActualizado={actualizarTurno}
          onSerieActualizada={onSerieActualizada}
          terminologia={terminologia}
          tiposTurno={tiposTurno}
          tiposTurnoHabilitado={tiposTurnoHabilitado}
          onEliminar={async (id) => {
            const supabase = createClient()
            // Capturar el google_event_id ANTES de borrar — mismo motivo que en
            // onEliminarFuturos: si el sync corre después del delete, no
            // encuentra la fila para saber qué evento borrar en GCal.
            const { data: turnoABorrar } = await supabase
              .from('turnos')
              .select('google_event_id')
              .eq('id', id)
              .single()
            const eventIdABorrar = turnoABorrar?.google_event_id ?? null

            if (eventIdABorrar) {
              fetch('/api/google-calendar/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ google_event_ids: [eventIdABorrar], action: 'delete' }),
              }).catch(() => {})
            }

            await supabase.from('turnos').delete().eq('id', id)
            setTurnos((prev) => prev.filter((t) => t.id !== id))
            if (eventIdABorrar) {
              setGoogleEvents((prev) => prev.filter((e) => e.id !== eventIdABorrar))
              setGoogleEventsDiaCompleto((prev) => prev.filter((e) => e.id !== eventIdABorrar))
            }
            setTurnoSeleccionado(null)
          }}
          onEliminarFuturos={async (turnoId, serieId, fechaHora) => {
            const supabase = createClient()
            // Capturar los google_event_id ANTES de borrar — si se dispara el
            // sync por serie_id+fecha después del delete, la query del lado del
            // servidor puede correr cuando esas filas ya no existen en la tabla
            // y no encontrar nada que borrar en Google Calendar (mismo bug ya
            // resuelto en doAplicarCambioSerie).
            const { data: turnosABorrar } = await supabase
              .from('turnos')
              .select('google_event_id')
              .eq('serie_recurrente_id', serieId)
              .gte('fecha_hora', fechaHora)
              .in('estado', ['pendiente', 'confirmado'])
            const eventIdsABorrar = (turnosABorrar ?? [])
              .map((t: { google_event_id: string | null }) => t.google_event_id)
              .filter((id): id is string => !!id)

            if (eventIdsABorrar.length > 0) {
              fetch('/api/google-calendar/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ google_event_ids: eventIdsABorrar, action: 'delete' }),
              }).catch(() => {})
            }

            await supabase
              .from('turnos')
              .delete()
              .eq('serie_recurrente_id', serieId)
              .gte('fecha_hora', fechaHora)
              .in('estado', ['pendiente', 'confirmado'])
            const { data: rest } = await supabase
              .from('turnos')
              .select('id')
              .eq('serie_recurrente_id', serieId)
              .gte('fecha_hora', new Date().toISOString())
              .limit(1)
            if (!rest || rest.length === 0) {
              await supabase.from('turnos_recurrentes').update({ activo: false }).eq('id', serieId)
            }
            setTurnos((prev) => prev.filter((t) => {
              if (t.serie_recurrente_id !== serieId) return true
              if (new Date(t.fecha_hora) < new Date(fechaHora)) return true
              return !['pendiente', 'confirmado'].includes(t.estado)
            }))
            // googleEvents es un caché client-side que solo agrega eventos, nunca
            // los saca — si no filtramos acá los que acabamos de borrar de GCal,
            // quedan como fantasmas grises hasta un reload completo de la página.
            if (eventIdsABorrar.length > 0) {
              setGoogleEvents((prev) => prev.filter((e) => !eventIdsABorrar.includes(e.id)))
              setGoogleEventsDiaCompleto((prev) => prev.filter((e) => !eventIdsABorrar.includes(e.id)))
            }
            setTurnoSeleccionado(null)
          }}
        />
      )}
    </div>
  )
}
