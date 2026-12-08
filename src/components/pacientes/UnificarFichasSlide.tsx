'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import SlideOver from '@/components/ui/SlideOver'
import { formatNombreCompleto } from '@/lib/utils'
import { pluralizar, armarElecciones, mostrarOtrosRegistros, totalOtrosRegistros, type LadoEleccion } from '@/lib/pacientes/unificar'
import './unificar-fichas.css'

interface Props {
  open: boolean
  onClose: () => void
  paciente: { id: string; nombre: string; apellido: string }
  // Se llama al cerrar DESPUÉS de una unificación exitosa — el padre decide
  // si alcanza con router.refresh() (la ficha actual sobrevivió) o si hay
  // que navegar a la ficha que queda (la actual fue la absorbida y ya no existe).
  onDone: (quedaId: string, absorbidaId: string) => void
  // 'listado' ajusta el único texto que distingue de dónde se abrió el slide
  // (PasoDos, "la que estás viendo" vs. "la ficha seleccionada"). Default 'ficha'.
  origen?: 'ficha' | 'listado'
}

type Motivo = 'dni' | 'telefono' | 'nombre' | 'email'
const MOTIVO_LABEL: Record<Motivo, string> = { dni: 'Mismo DNI', telefono: 'Mismo teléfono', nombre: 'Mismo nombre', email: 'Mismo email' }

type Candidato = {
  id: string
  nombre: string
  apellido: string
  codigoPaciente: string
  dni: string | null
  activo: boolean
  cantidadTurnos: number
  dniDistinto: boolean
  motivos: { clave: Motivo; label: string }[]
}

type FichaInfo = { id: string; nombre: string; apellido: string; codigoPaciente: string; dni: string | null }
type FichaResumen = { turnos: number; notasClinicas: number; cobros: number; archivos: number; otros: number }
type CampoDiferente = { key: string; label: string; valorActual: unknown; valorOtra: unknown }
type CampoCompletado = { key: string; label: string; valor: unknown; desde: 'actual' | 'otra' }
type CampoIgual = { key: string; label: string; valor: unknown }
type GrupoOS = { estado: 'igual' | 'completa_actual' | 'completa_otra' | 'difieren'; valorActual: string | null; valorOtra: string | null } | null

type RespuestaComparar =
  | { bloqueado: true; motivo: 'dni_distinto'; fichaActual: FichaInfo; otraFicha: FichaInfo }
  | {
      bloqueado: false
      fichaActual: FichaInfo & { resumen: FichaResumen }
      otraFicha: FichaInfo & { resumen: FichaResumen }
      difieren: CampoDiferente[]
      completanSolos: CampoCompletado[]
      iguales: CampoIgual[]
      obraSocial: GrupoOS
      textoLibreUnido: { key: string; label: string }[]
    }

type Paso = 'paso1' | 'paso2' | 'bloqueo' | 'paso3' | 'procesando' | 'exito' | 'error'

function iniciales(nombre: string, apellido: string): string {
  return `${nombre[0] ?? ''}${apellido[0] ?? ''}`.toUpperCase()
}

function formatearValor(valor: unknown): string {
  if (valor === null || valor === undefined) return '—'
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No'
  return String(valor)
}

const CATEGORIAS_MOVER: { key: keyof Omit<FichaResumen, 'otros'>; label: string; icono: JSX.Element }[] = [
  { key: 'turnos', label: 'Turnos', icono: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
  { key: 'notasClinicas', label: 'Notas clínicas', icono: <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></> },
  { key: 'cobros', label: 'Cobros', icono: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></> },
  { key: 'archivos', label: 'Archivos', icono: <path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7" /> },
]

export default function UnificarFichasSlide({ open, onClose, paciente, onDone, origen = 'ficha' }: Props) {
  const router = useRouter()
  const [paso, setPaso] = useState<Paso>('paso1')

  const [busqueda, setBusqueda] = useState('')
  const [sugerencias, setSugerencias] = useState<Candidato[] | null>(null)
  const [cargandoSugerencias, setCargandoSugerencias] = useState(true)
  const [resultadosBusqueda, setResultadosBusqueda] = useState<Candidato[] | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [candidatoId, setCandidatoId] = useState<string | null>(null)

  const [comparacion, setComparacion] = useState<RespuestaComparar | null>(null)
  const [cargandoComparar, setCargandoComparar] = useState(false)
  const [fichaActualEsQueda, setFichaActualEsQueda] = useState(true)
  const [selecciones, setSelecciones] = useState<Record<string, LadoEleccion>>({})

  const [error, setError] = useState<string | null>(null)
  const [erroInline, setErrorInline] = useState<string | null>(null)
  const [movidos, setMovidos] = useState<Record<string, number>>({})

  const nombreCompleto = formatNombreCompleto(paciente.nombre, paciente.apellido)
  const cancelado = useRef(false)

  async function cargarSugerencias() {
    setCargandoSugerencias(true)
    try {
      const res = await fetch(`/api/pacientes/${paciente.id}/duplicados`)
      const data = await res.json()
      if (cancelado.current) return
      const items: Candidato[] = res.ok ? data.items : []
      setSugerencias(items)
    } catch {
      if (!cancelado.current) setSugerencias([])
    } finally {
      if (!cancelado.current) setCargandoSugerencias(false)
    }
  }

  useEffect(() => {
    cancelado.current = false
    if (!open) return
    setPaso('paso1')
    setBusqueda('')
    setSugerencias(null)
    setResultadosBusqueda(null)
    setCandidatoId(null)
    setComparacion(null)
    setFichaActualEsQueda(true)
    setSelecciones({})
    setError(null)
    setErrorInline(null)
    setMovidos({})
    cargarSugerencias()
    return () => { cancelado.current = true }
    // paciente.id en las deps: el slide ahora puede reabrirse para una ficha
    // distinta sin desmontarse (ver ListaPacientes) — sin esto, si alguna vez
    // paciente cambia mientras open ya era true, quedaría el estado de la
    // ficha anterior (paso, búsqueda, comparación) pisado encima.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, paciente.id])

  // Búsqueda a mano, debounce 300ms — mismo patrón que ListaPacientes.tsx.
  useEffect(() => {
    const texto = busqueda.trim()
    if (!texto) { setResultadosBusqueda(null); setBuscando(false); return }
    setBuscando(true)
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/pacientes/${paciente.id}/duplicados?q=${encodeURIComponent(texto)}`)
        const data = await res.json()
        if (cancelado.current) return
        setResultadosBusqueda(res.ok ? data.items : [])
      } catch {
        if (!cancelado.current) setResultadosBusqueda([])
      } finally {
        if (!cancelado.current) setBuscando(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [busqueda, paciente.id])

  const listaActual = resultadosBusqueda ?? sugerencias ?? []
  useEffect(() => {
    // Nunca autoseleccionar: si el candidato elegido ya no está en la lista
    // (cambió la búsqueda), se vuelve a "sin elegir" — nunca al primero.
    if (!listaActual.some((c) => c.id === candidatoId)) setCandidatoId(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultadosBusqueda, sugerencias])

  function cerrarSlide() {
    if (paso === 'procesando') return
    if (paso === 'exito' && comparacion && !comparacion.bloqueado) {
      const quedaId = fichaActualEsQueda ? comparacion.fichaActual.id : comparacion.otraFicha.id
      const absorbidaId = fichaActualEsQueda ? comparacion.otraFicha.id : comparacion.fichaActual.id
      onDone(quedaId, absorbidaId)
      return
    }
    onClose()
  }

  async function handleContinuarPaso1() {
    if (!candidatoId) return
    setCargandoComparar(true)
    setErrorInline(null)
    try {
      const res = await fetch(`/api/pacientes/unificar/comparar?queda=${paciente.id}&otra=${candidatoId}`)
      const data = await res.json() as RespuestaComparar
      if (!res.ok) { setErrorInline('No pudimos cargar la comparación. Probá de nuevo.'); return }
      setComparacion(data)
      setFichaActualEsQueda(true)
      setSelecciones({})
      setPaso(data.bloqueado ? 'bloqueo' : 'paso2')
    } catch {
      setErrorInline('No pudimos cargar la comparación. Probá de nuevo.')
    } finally {
      setCargandoComparar(false)
    }
  }

  function handleVolver() {
    if (paso === 'paso2' || paso === 'bloqueo') setPaso('paso1')
    else if (paso === 'paso3') setPaso('paso2')
  }

  function handleElegirOtra() {
    setComparacion(null)
    setPaso('paso1')
  }

  function handleEditarDni() {
    if (!comparacion) return
    const otraId = comparacion.otraFicha.id
    onClose()
    router.push(`/pacientes/${otraId}?edit=1`)
  }

  async function handleConfirmar() {
    if (!comparacion || comparacion.bloqueado) return
    setPaso('procesando')
    setError(null)
    const quedaId = fichaActualEsQueda ? comparacion.fichaActual.id : comparacion.otraFicha.id
    const absorbidaId = fichaActualEsQueda ? comparacion.otraFicha.id : comparacion.fichaActual.id
    const elecciones = armarElecciones(selecciones, fichaActualEsQueda)
    try {
      const res = await fetch('/api/pacientes/unificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quedaId, absorbidaId, elecciones }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.mensaje ?? 'No pudimos unificar las fichas.')
        setPaso('error')
        return
      }
      setMovidos(data.movidos ?? {})
      setPaso('exito')
    } catch {
      setError('No pudimos unificar las fichas.')
      setPaso('error')
    }
  }

  function handleVerFicha() {
    if (!comparacion || comparacion.bloqueado) return
    const quedaId = fichaActualEsQueda ? comparacion.fichaActual.id : comparacion.otraFicha.id
    onClose()
    router.push(`/pacientes/${quedaId}`)
  }

  const totalPasos = 3
  const numeroPaso = paso === 'paso1' ? 1 : paso === 'paso2' || paso === 'bloqueo' ? 2 : paso === 'paso3' ? 3 : null
  const tituloPaso =
    paso === 'paso1' ? 'Elegir la otra ficha' :
    paso === 'paso2' || paso === 'bloqueo' ? 'Comparar' :
    paso === 'paso3' ? 'Confirmar' : ''

  const header = (
    <div className="flex items-start justify-between px-6 py-5 border-b border-gray-200 flex-shrink-0">
      <div className="uf-hdr-tx">
        <h2>{paso === 'procesando' ? 'Unificando fichas' : paso === 'exito' ? 'Fichas unificadas' : 'Unificar fichas'}</h2>
        {paso === 'paso1' && <p>Juntá dos fichas del mismo paciente en una sola.</p>}
        {(paso === 'paso2' || paso === 'bloqueo') && comparacion && (
          <p>{nombreCompleto} y {formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)}</p>
        )}
        {paso === 'paso3' && <p>Revisá lo que se va a mover antes de unir.</p>}
        {numeroPaso && (
          <div className="uf-stp" role="img" aria-label={`Paso ${numeroPaso} de ${totalPasos}`}>
            {[1, 2, 3].map((n) => <i key={n} className={n <= numeroPaso ? 'on' : ''} />)}
          </div>
        )}
        {numeroPaso && <div className="uf-stp-t">Paso {numeroPaso} de {totalPasos} · {tituloPaso}</div>}
      </div>
      <button
        onClick={cerrarSlide}
        disabled={paso === 'procesando'}
        className="flex-shrink-0 p-1 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        aria-label="Cerrar"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )

  const footer = (() => {
    if (paso === 'paso1') {
      return (
        <div className="uf-foot">
          <button type="button" className="btn" onClick={cerrarSlide}>Cancelar</button>
          <button type="button" className="btn primary" disabled={!candidatoId || cargandoComparar} onClick={handleContinuarPaso1}>
            {cargandoComparar ? 'Cargando…' : 'Continuar'}
          </button>
        </div>
      )
    }
    if (paso === 'paso2' && comparacion && !comparacion.bloqueado) {
      const faltanElecciones =
        comparacion.difieren.some((c) => !selecciones[c.key]) ||
        (comparacion.obraSocial?.estado === 'difieren' && !selecciones.obra_social)
      return (
        <div className="uf-foot">
          <button type="button" className="uf-foot-volver" onClick={handleVolver}>‹ Volver</button>
          <button type="button" className="btn" onClick={cerrarSlide}>Cancelar</button>
          <button type="button" className="btn primary" disabled={faltanElecciones} onClick={() => setPaso('paso3')}>Continuar</button>
        </div>
      )
    }
    if (paso === 'bloqueo') {
      return (
        <div className="uf-foot">
          <button type="button" className="uf-foot-volver" onClick={handleVolver}>‹ Volver</button>
          <button type="button" className="btn" onClick={cerrarSlide}>Cancelar</button>
          <button type="button" className="btn primary" disabled aria-disabled="true">Continuar</button>
        </div>
      )
    }
    if (paso === 'paso3') {
      return (
        <div className="uf-foot">
          <button type="button" className="uf-foot-volver" onClick={handleVolver}>‹ Volver</button>
          <button type="button" className="btn" onClick={cerrarSlide}>Cancelar</button>
          <button type="button" className="btn primary" onClick={handleConfirmar}>
            <svg viewBox="0 0 24 24"><circle cx="6" cy="5.5" r="2.5" /><circle cx="6" cy="18.5" r="2.5" /><circle cx="18" cy="14" r="2.5" /><path d="M6 8v8M8.2 6.4C13 7 18 8 18 11.5" /></svg>
            Unificar fichas
          </button>
        </div>
      )
    }
    if (paso === 'procesando') {
      return (
        <div className="uf-foot">
          <button type="button" className="btn" disabled aria-disabled="true">Cancelar</button>
        </div>
      )
    }
    if (paso === 'exito' && comparacion && !comparacion.bloqueado) {
      const quedaNombre = fichaActualEsQueda ? nombreCompleto : formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)
      return (
        <div className="uf-foot">
          <button type="button" className="btn" onClick={cerrarSlide}>Cerrar</button>
          <button type="button" className="btn primary" onClick={handleVerFicha}>Ver ficha de {quedaNombre}</button>
        </div>
      )
    }
    if (paso === 'error') {
      return (
        <div className="uf-foot">
          <button type="button" className="btn" onClick={cerrarSlide}>Cerrar</button>
          <button type="button" className="btn primary" onClick={handleConfirmar}>
            <svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14-4L4 9" /><path d="M4 4v5h5" /><path d="M4 13a8 8 0 0 0 14 4l2-2" /><path d="M20 20v-5h-5" /></svg>
            Reintentar
          </button>
        </div>
      )
    }
    return null
  })()

  return (
    <SlideOver open={open} onClose={cerrarSlide} title="Unificar fichas" width="xl" noPadding header={header} footer={footer}>
      <div className="uf-body" style={{ padding: 20 }}>
        {erroInline && <p style={{ color: 'var(--danger)', fontSize: 13, margin: 0 }}>{erroInline}</p>}

        {paso === 'paso1' && (
          <PasoUno
            nombreCompleto={nombreCompleto}
            cargando={cargandoSugerencias}
            lista={listaActual}
            buscando={buscando}
            busqueda={busqueda}
            setBusqueda={setBusqueda}
            candidatoId={candidatoId}
            setCandidatoId={setCandidatoId}
            hayBusqueda={!!busqueda.trim()}
          />
        )}

        {paso === 'paso2' && comparacion && !comparacion.bloqueado && (
          <PasoDos
            nombreActual={nombreCompleto}
            comparacion={comparacion}
            fichaActualEsQueda={fichaActualEsQueda}
            setFichaActualEsQueda={setFichaActualEsQueda}
            selecciones={selecciones}
            setSelecciones={setSelecciones}
            origen={origen}
          />
        )}

        {paso === 'bloqueo' && comparacion && comparacion.bloqueado && (
          <Bloqueo onEditarDni={handleEditarDni} onElegirOtra={handleElegirOtra} />
        )}

        {paso === 'paso3' && comparacion && !comparacion.bloqueado && (
          <PasoTres
            nombreActual={nombreCompleto}
            comparacion={comparacion}
            fichaActualEsQueda={fichaActualEsQueda}
            selecciones={selecciones}
          />
        )}

        {paso === 'procesando' && (
          <div className="uf-center" aria-live="polite">
            <div className="uf-spin" role="status" aria-label="Procesando" />
            <h3>Unificando las fichas…</h3>
            <p>Estamos pasando todo el historial a una sola ficha. No cierres este panel hasta que termine.</p>
            <ul className="uf-prs">
              {CATEGORIAS_MOVER.map(({ key, label }) => (
                <li key={key} className="uf-pr">
                  <span className="uf-pi"><span className="uf-mini-spin" /></span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
        )}

        {paso === 'exito' && comparacion && !comparacion.bloqueado && (
          <Exito
            nombreQueda={fichaActualEsQueda ? nombreCompleto : formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)}
            codigoAbsorbida={fichaActualEsQueda ? comparacion.otraFicha.codigoPaciente : comparacion.fichaActual.codigoPaciente}
            movidos={movidos}
          />
        )}

        {paso === 'error' && <ErrorPaso mensaje={error} onReintentar={handleConfirmar} />}
      </div>
    </SlideOver>
  )
}

// ---------- Paso 1 ----------

function PasoUno({
  nombreCompleto, cargando, lista, buscando, busqueda, setBusqueda, candidatoId, setCandidatoId, hayBusqueda,
}: {
  nombreCompleto: string
  cargando: boolean
  lista: Candidato[]
  buscando: boolean
  busqueda: string
  setBusqueda: (v: string) => void
  candidatoId: string | null
  setCandidatoId: (id: string) => void
  hayBusqueda: boolean
}) {
  // Único return con el input del buscador SIEMPRE presente, con la misma
  // key ("search") en las dos vistas — React lo reconcilia por key en vez de
  // por posición, así que mover el input de lugar (abajo en "Posibles
  // duplicados", arriba en "Resultados") nunca lo desmonta: no se pierde
  // foco ni caret al tipear de corrido. Antes, el buscador era una variable
  // JSX local que ocupaba una posición distinta del array de hijos en cada
  // rama del if/return — misma "identidad" en el código, pero un nodo del
  // árbol distinto para React, que lo desmontaba y remontaba en cada toggle.
  return (
    <>
      {!hayBusqueda && (
        <section key="dups">
          <div className="uf-sh"><h3>Posibles duplicados</h3>{!cargando && <span className="uf-cnt">{lista.length}</span>}</div>
          {cargando ? (
            <p className="uf-sp">Buscando posibles duplicados…</p>
          ) : lista.length === 0 ? (
            <div className="uf-empty">
              <span className="uf-ei"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" /></svg></span>
              <b>No encontramos posibles duplicados</b>
              <p>Ninguna otra ficha comparte nombre, teléfono, email o DNI con la de {nombreCompleto}.</p>
            </div>
          ) : (
            <>
              <p className="uf-sp">Fichas que se parecen a la de <b>{nombreCompleto}</b>. Elegí la que querés unir.</p>
              <ListaCandidatos lista={lista} candidatoId={candidatoId} setCandidatoId={setCandidatoId} conMotivos />
            </>
          )}
        </section>
      )}

      {!hayBusqueda && <div key="or" className="uf-or"><span>o buscá a mano</span></div>}

      <div key="search" className="uf-srch">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
        <input
          type="text"
          placeholder="Buscar por nombre, DNI, teléfono o email"
          autoComplete="off"
          aria-label="Buscar paciente"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>

      {hayBusqueda && (
        <section key="results">
          <div className="uf-sh"><h3>Resultados</h3>{!buscando && <span className="uf-cnt">{lista.length}</span>}</div>
          {buscando ? (
            <p className="uf-sp">Buscando…</p>
          ) : lista.length === 0 ? (
            <div className="uf-empty">
              <span className="uf-ei"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg></span>
              <b>No encontramos pacientes con «{busqueda.trim()}»</b>
              <p>Probá con el nombre completo, el DNI, el teléfono o el email. La ficha actual no aparece en los resultados.</p>
            </div>
          ) : (
            <ListaCandidatos lista={lista} candidatoId={candidatoId} setCandidatoId={setCandidatoId} conMotivos={false} />
          )}
        </section>
      )}
    </>
  )
}

function ListaCandidatos({
  lista, candidatoId, setCandidatoId, conMotivos,
}: {
  lista: Candidato[]
  candidatoId: string | null
  setCandidatoId: (id: string) => void
  conMotivos: boolean
}) {
  return (
    <div className="uf-cands">
      {lista.map((c) => {
        const nombre = formatNombreCompleto(c.nombre, c.apellido)
        return (
          <label key={c.id} className={`uf-cand${candidatoId === c.id ? ' on' : ''}`}>
            <input type="radio" name="uf-candidato" checked={candidatoId === c.id} onChange={() => setCandidatoId(c.id)} style={{ position: 'absolute', opacity: 0 }} />
            <span className="uf-rd" />
            <span className="uf-av" aria-hidden="true">{iniciales(c.nombre, c.apellido)}</span>
            <span className="uf-cb">
              <b>{nombre}</b>
              <em><span className="mono">{c.codigoPaciente}</span>{c.dni ? ` · DNI ${c.dni}` : ''} · {c.cantidadTurnos} {pluralizar(c.cantidadTurnos, 'turno', 'turnos')}</em>
              {conMotivos && (c.motivos.length > 0 || c.dniDistinto) && (
                <span className="uf-rsl">
                  {c.dniDistinto && <span className="uf-rs warn">DNI distinto</span>}
                  {c.motivos.map((m) => <span key={m.clave} className="uf-rs">{MOTIVO_LABEL[m.clave]}</span>)}
                </span>
              )}
            </span>
          </label>
        )
      })}
    </div>
  )
}

// ---------- Paso 2 ----------

function PasoDos({
  nombreActual, comparacion, fichaActualEsQueda, setFichaActualEsQueda, selecciones, setSelecciones, origen,
}: {
  nombreActual: string
  comparacion: Extract<RespuestaComparar, { bloqueado: false }>
  fichaActualEsQueda: boolean
  setFichaActualEsQueda: (v: boolean) => void
  selecciones: Record<string, LadoEleccion>
  setSelecciones: (fn: (prev: Record<string, LadoEleccion>) => Record<string, LadoEleccion>) => void
  origen: 'ficha' | 'listado'
}) {
  const nombreOtra = formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)
  const r = comparacion.fichaActual.resumen
  const ro = comparacion.otraFicha.resumen
  const resumenTxt = (s: FichaResumen) =>
    `${s.turnos} ${pluralizar(s.turnos, 'turno', 'turnos')} · ${s.notasClinicas} ${pluralizar(s.notasClinicas, 'nota', 'notas')} · ${s.cobros} ${pluralizar(s.cobros, 'cobro', 'cobros')} · ${s.archivos} ${pluralizar(s.archivos, 'archivo', 'archivos')}`

  function elegir(key: string, lado: LadoEleccion) {
    setSelecciones((prev) => ({ ...prev, [key]: lado }))
  }

  return (
    <>
      <section>
        <div className="uf-sh"><h3>Qué ficha queda</h3></div>
        <div className="uf-keeps">
          <label className={`uf-keep${fichaActualEsQueda ? ' on' : ''}`}>
            <input type="radio" name="uf-queda" checked={fichaActualEsQueda} onChange={() => setFichaActualEsQueda(true)} style={{ position: 'absolute', opacity: 0 }} />
            <span className="uf-rd" />
            <span className="uf-av" aria-hidden="true">{iniciales(comparacion.fichaActual.nombre, comparacion.fichaActual.apellido)}</span>
            <span className="uf-cb">
              <b>{nombreActual}</b>
              <em><span className="mono">{comparacion.fichaActual.codigoPaciente}</span> · {origen === 'listado' ? 'la ficha seleccionada' : 'la que estás viendo'}</em>
              <em className="ct">{resumenTxt(r)}</em>
            </span>
          </label>
          <label className={`uf-keep${!fichaActualEsQueda ? ' on' : ''}`}>
            <input type="radio" name="uf-queda" checked={!fichaActualEsQueda} onChange={() => setFichaActualEsQueda(false)} style={{ position: 'absolute', opacity: 0 }} />
            <span className="uf-rd" />
            <span className="uf-av" aria-hidden="true">{iniciales(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)}</span>
            <span className="uf-cb">
              <b>{nombreOtra}</b>
              <em><span className="mono">{comparacion.otraFicha.codigoPaciente}</span></em>
              <em className="ct">{resumenTxt(ro)}</em>
            </span>
          </label>
        </div>
        <p className="uf-sp mt">La otra ficha se elimina y todo su historial pasa a la que queda.</p>
      </section>

      <section>
        <div className="uf-sh"><h3>Datos de la ficha</h3></div>
        <div className="uf-cmp">
          <div className="uf-cmp-h" aria-hidden="true">
            <span />
            <span>Ficha actual · <span className="mono">{comparacion.fichaActual.codigoPaciente}</span></span>
            <span>Otra ficha · <span className="mono">{comparacion.otraFicha.codigoPaciente}</span></span>
          </div>

          {comparacion.difieren.length > 0 && (
            <>
              <div className="uf-cmp-g warn"><b>Difieren en {comparacion.difieren.length} {pluralizar(comparacion.difieren.length, 'dato', 'datos')}</b><span>Elegí cuál conservar</span></div>
              {comparacion.difieren.map((c) => (
                <div key={c.key} className="uf-cmp-r">
                  <div className="uf-cmp-k">{c.label}</div>
                  <label className={`uf-opt${selecciones[c.key] === 'actual' ? ' on' : ''}`}>
                    <input type="radio" name={`uf-f-${c.key}`} checked={selecciones[c.key] === 'actual'} onChange={() => elegir(c.key, 'actual')} style={{ position: 'absolute', opacity: 0 }} />
                    <span className="uf-rd sm" />
                    <span className="uf-ov"><span className="uf-src">Ficha actual</span>{formatearValor(c.valorActual)}</span>
                  </label>
                  <label className={`uf-opt${selecciones[c.key] === 'otra' ? ' on' : ''}`}>
                    <input type="radio" name={`uf-f-${c.key}`} checked={selecciones[c.key] === 'otra'} onChange={() => elegir(c.key, 'otra')} style={{ position: 'absolute', opacity: 0 }} />
                    <span className="uf-rd sm" />
                    <span className="uf-ov"><span className="uf-src">Otra ficha</span>{formatearValor(c.valorOtra)}</span>
                  </label>
                </div>
              ))}
            </>
          )}

          {comparacion.obraSocial?.estado === 'difieren' && (
            <div className="uf-cmp-r">
              <div className="uf-cmp-k">Obra social</div>
              <label className={`uf-opt${selecciones.obra_social === 'actual' ? ' on' : ''}`}>
                <input type="radio" name="uf-f-obra_social" checked={selecciones.obra_social === 'actual'} onChange={() => elegir('obra_social', 'actual')} style={{ position: 'absolute', opacity: 0 }} />
                <span className="uf-rd sm" />
                <span className="uf-ov"><span className="uf-src">Ficha actual</span>{formatearValor(comparacion.obraSocial.valorActual)}</span>
              </label>
              <label className={`uf-opt${selecciones.obra_social === 'otra' ? ' on' : ''}`}>
                <input type="radio" name="uf-f-obra_social" checked={selecciones.obra_social === 'otra'} onChange={() => elegir('obra_social', 'otra')} style={{ position: 'absolute', opacity: 0 }} />
                <span className="uf-rd sm" />
                <span className="uf-ov"><span className="uf-src">Otra ficha</span>{formatearValor(comparacion.obraSocial.valorOtra)}</span>
              </label>
            </div>
          )}

          {(comparacion.completanSolos.length > 0 || comparacion.textoLibreUnido.length > 0 || (comparacion.obraSocial && comparacion.obraSocial.estado !== 'igual' && comparacion.obraSocial.estado !== 'difieren')) && (
            <>
              <div className="uf-cmp-g ok"><b>Se completan solos · {comparacion.completanSolos.length + comparacion.textoLibreUnido.length + (comparacion.obraSocial && comparacion.obraSocial.estado.startsWith('completa') ? 1 : 0)}</b><span>Uno de los dos está vacío</span></div>
              {comparacion.completanSolos.map((c) => (
                <div key={c.key} className="uf-cmp-r auto">
                  <div className="uf-cmp-k">{c.label}</div>
                  <div className="uf-av-v">
                    <span className="uf-ov">{formatearValor(c.valor)}</span>
                    <span className="uf-tag-ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Se completa sola · de {c.desde === 'actual' ? 'la ficha actual' : 'la otra ficha'}</span>
                  </div>
                </div>
              ))}
              {comparacion.obraSocial?.estado === 'completa_actual' && (
                <div className="uf-cmp-r auto">
                  <div className="uf-cmp-k">Obra social</div>
                  <div className="uf-av-v">
                    <span className="uf-ov">{comparacion.obraSocial.valorActual}</span>
                    <span className="uf-tag-ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Se completa sola · de la ficha actual</span>
                  </div>
                </div>
              )}
              {comparacion.obraSocial?.estado === 'completa_otra' && (
                <div className="uf-cmp-r auto">
                  <div className="uf-cmp-k">Obra social</div>
                  <div className="uf-av-v">
                    <span className="uf-ov">{comparacion.obraSocial.valorOtra}</span>
                    <span className="uf-tag-ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Se completa sola · de la otra ficha</span>
                  </div>
                </div>
              )}
              {comparacion.textoLibreUnido.map((c) => (
                <div key={c.key} className="uf-cmp-r auto">
                  <div className="uf-cmp-k">{c.label}</div>
                  <div className="uf-av-v">
                    <span className="uf-tag-ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Se unen los textos de las dos fichas</span>
                  </div>
                </div>
              ))}
            </>
          )}

          {(comparacion.iguales.length > 0 || comparacion.obraSocial?.estado === 'igual') && (
            <>
              <div className="uf-cmp-g"><b>Iguales en las dos · {comparacion.iguales.length + (comparacion.obraSocial?.estado === 'igual' ? 1 : 0)}</b></div>
              {comparacion.obraSocial?.estado === 'igual' && (
                <div className="uf-cmp-r same">
                  <div className="uf-cmp-k">Obra social</div>
                  <div className="uf-av-v"><span className="uf-ov">{comparacion.obraSocial.valorActual}</span></div>
                </div>
              )}
              {comparacion.iguales.map((c) => (
                <div key={c.key} className="uf-cmp-r same">
                  <div className="uf-cmp-k">{c.label}</div>
                  <div className="uf-av-v"><span className="uf-ov mono">{formatearValor(c.valor)}</span></div>
                </div>
              ))}
            </>
          )}
        </div>
      </section>
    </>
  )
}

// ---------- Bloqueo por DNI distinto ----------

function Bloqueo({ onEditarDni, onElegirOtra }: { onEditarDni: () => void; onElegirOtra: () => void }) {
  return (
    <div className="uf-res bad" role="alert">
      <div className="uf-ri"><svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></svg></div>
      <h3>Tienen DNI distinto</h3>
      <p>Si es un error de carga, corregilo antes de unificar.</p>
      <div className="uf-opts" style={{ marginTop: 14 }}>
        <button type="button" className="uf-so-opt" onClick={onEditarDni}>
          <span className="uf-oi"><svg viewBox="0 0 24 24"><path d="M12 20h9M16 3l5 5-11 11H5v-5z" /></svg></span>
          <span><b>Editar el DNI de una de las fichas</b><em>Cuando coincidan, vas a poder volver y unificarlas.</em></span>
          <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
        </button>
        <button type="button" className="uf-so-opt" onClick={onElegirOtra}>
          <span className="uf-oi"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" /></svg></span>
          <span><b>Elegir otra ficha</b><em>Si no son la misma persona, volvé y elegí otra.</em></span>
          <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </div>
  )
}

// ---------- Paso 3 ----------

function PasoTres({
  nombreActual, comparacion, fichaActualEsQueda, selecciones,
}: {
  nombreActual: string
  comparacion: Extract<RespuestaComparar, { bloqueado: false }>
  fichaActualEsQueda: boolean
  selecciones: Record<string, LadoEleccion>
}) {
  const quedaInfo = fichaActualEsQueda ? comparacion.fichaActual : comparacion.otraFicha
  const absorbidaInfo = fichaActualEsQueda ? comparacion.otraFicha : comparacion.fichaActual
  const nombreQueda = fichaActualEsQueda ? nombreActual : formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)
  const nombreAbsorbida = fichaActualEsQueda ? formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido) : nombreActual

  function valorFinal(key: string): string {
    const campo = comparacion.difieren.find((c) => c.key === key)
    if (campo) {
      const lado = selecciones[key]
      const valor = lado === 'otra' ? campo.valorOtra : campo.valorActual
      return formatearValor(valor)
    }
    const completado = comparacion.completanSolos.find((c) => c.key === key)
    if (completado) return formatearValor(completado.valor)
    const igual = comparacion.iguales.find((c) => c.key === key)
    if (igual) return formatearValor(igual.valor)
    return '—'
  }

  function obraSocialFinal(): string {
    const os = comparacion.obraSocial
    if (!os) return '—'
    if (os.estado === 'igual') return os.valorActual ?? '—'
    if (os.estado === 'completa_actual') return os.valorActual ?? '—'
    if (os.estado === 'completa_otra') return os.valorOtra ?? '—'
    const lado = selecciones.obra_social
    return (lado === 'otra' ? os.valorOtra : os.valorActual) ?? '—'
  }

  const resumenQueda = quedaInfo.resumen
  const resumenAbsorbida = absorbidaInfo.resumen

  return (
    <>
      <section>
        <div className="uf-sh"><h3>Cómo queda la ficha</h3></div>
        <div className="uf-result">
          <div className="uf-rh">
            <span className="uf-av" aria-hidden="true">{iniciales(quedaInfo.nombre, quedaInfo.apellido)}</span>
            <span className="uf-cb"><b>{nombreQueda}</b><em><span className="mono">{quedaInfo.codigoPaciente}</span> · se conserva esta ficha</em></span>
          </div>
          <dl className="uf-rd-l">
            <div><dt>Email</dt><dd>{valorFinal('email')}</dd></div>
            <div><dt>Teléfono</dt><dd className="mono">{valorFinal('telefono')}</dd></div>
            <div><dt>Domicilio</dt><dd>{valorFinal('domicilio')}</dd></div>
            <div><dt>Obra social</dt><dd>{obraSocialFinal()}</dd></div>
          </dl>
        </div>
      </section>

      <section>
        <div className="uf-sh"><h3>Qué se mueve</h3></div>
        <ul className="uf-mvs">
          {CATEGORIAS_MOVER.map(({ key, label, icono }) => {
            const cantidadAbsorbida = resumenAbsorbida[key]
            const total = resumenQueda[key] + resumenAbsorbida[key]
            return (
              <li key={key} className={`uf-mv${cantidadAbsorbida === 0 ? ' zero' : ''}`}>
                <span className="uf-oi"><svg viewBox="0 0 24 24">{icono}</svg></span>
                <span className="uf-mt">
                  <b>{label}</b>
                  {cantidadAbsorbida === 0 ? (
                    <em>No hay nada para mover</em>
                  ) : (
                    <em>{pluralizar(cantidadAbsorbida, 'Se pasa', 'Se pasan')} {cantidadAbsorbida} desde <span className="mono">{absorbidaInfo.codigoPaciente}</span></em>
                  )}
                </span>
                <span className="uf-tot"><b>{total}</b><em>en total</em></span>
              </li>
            )
          })}
          {mostrarOtrosRegistros(resumenQueda, resumenAbsorbida) && (
            <li className={`uf-mv${resumenAbsorbida.otros === 0 ? ' zero' : ''}`}>
              <span className="uf-oi"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12h.01M12 12h.01M16 12h.01" /></svg></span>
              <span className="uf-mt">
                <b>Otros registros</b>
                {resumenAbsorbida.otros === 0 ? (
                  <em>No hay nada para mover</em>
                ) : (
                  <em>{pluralizar(resumenAbsorbida.otros, 'Se pasa', 'Se pasan')} {resumenAbsorbida.otros} desde <span className="mono">{absorbidaInfo.codigoPaciente}</span></em>
                )}
              </span>
              <span className="uf-tot"><b>{totalOtrosRegistros(resumenQueda, resumenAbsorbida)}</b><em>en total</em></span>
            </li>
          )}
        </ul>
      </section>

      <div className="uf-al" role="alert">
        <span className="uf-ai"><svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></svg></span>
        <div>
          <p className="uf-at">Vas a unir las fichas de <b>{nombreActual}</b> y <b>{formatNombreCompleto(comparacion.otraFicha.nombre, comparacion.otraFicha.apellido)}</b> en una sola. Esta acción no se puede deshacer.</p>
          <p className="uf-as">La ficha <span className="mono">{absorbidaInfo.codigoPaciente}</span> se elimina y todo su historial pasa a <span className="mono">{quedaInfo.codigoPaciente}</span>.</p>
        </div>
      </div>
    </>
  )
}

// ---------- Éxito / Error ----------

function Exito({ nombreQueda, codigoAbsorbida, movidos }: { nombreQueda: string; codigoAbsorbida: string; movidos: Record<string, number> }) {
  const bucket = { turnos: 0, notasClinicas: 0, cobros: 0, archivos: 0 }
  const mapa: Record<string, keyof typeof bucket> = { turnos: 'turnos', notas_clinicas: 'notasClinicas', cobros: 'cobros', archivos_paciente: 'archivos' }
  for (const [tabla, cantidad] of Object.entries(movidos)) {
    const campo = mapa[tabla]
    if (campo) bucket[campo] += cantidad
  }

  return (
    <>
      <div className="uf-res okk">
        <div className="uf-ri"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
        <h3>Listo, unificamos las fichas</h3>
        <p>{nombreQueda} ahora tiene todo su historial en una sola ficha. La ficha <span className="mono">{codigoAbsorbida}</span> ya no existe.</p>
      </div>
      <dl className="uf-sum">
        <div><dt>Turnos</dt><dd>{bucket.turnos}</dd></div>
        <div><dt>Notas clínicas</dt><dd>{bucket.notasClinicas}</dd></div>
        <div><dt>Cobros</dt><dd>{bucket.cobros}</dd></div>
        <div><dt>Archivos</dt><dd>{bucket.archivos}</dd></div>
      </dl>
    </>
  )
}

function ErrorPaso({ mensaje, onReintentar }: { mensaje: string | null; onReintentar: () => void }) {
  return (
    <>
      <div className="uf-res bad" role="alert">
        <div className="uf-ri"><svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></svg></div>
        <h3>No pudimos unificar las fichas</h3>
        <p>{mensaje ?? 'Pasó algo de nuestro lado.'} <b>No se hizo ningún cambio</b>: las dos fichas siguen como estaban, con todo su historial.</p>
      </div>
      <div className="uf-opts">
        <button type="button" className="uf-so-opt" onClick={onReintentar}>
          <span className="uf-oi"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14-4L4 9" /><path d="M4 4v5h5" /><path d="M4 13a8 8 0 0 0 14 4l2-2" /><path d="M20 20v-5h-5" /></svg></span>
          <span><b>Reintentar</b><em>Si vuelve a fallar, probá de nuevo en unos minutos.</em></span>
          <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </>
  )
}
