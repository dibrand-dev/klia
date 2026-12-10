'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

// El widget (Zoho SalesIQ) vive aislado en el sitio de la landing, nunca
// cargado dentro de esta app — este componente solo lo embebe por iframe
// cross-origin y le pasa contexto explícito por postMessage.
const CHAT_ORIGIN = 'https://www.klia.com.ar'
const CHAT_SRC = `${CHAT_ORIGIN}/chat-soporte`

// Ruta → etiqueta de sección fija. Nunca se manda el pathname, el título,
// la query ni ningún dato de paciente — solo esta etiqueta. Ruta sin match
// acá cae en 'Otra'.
const SECCIONES: { patron: RegExp; etiqueta: string }[] = [
  { patron: /^\/dashboard$/, etiqueta: 'Inicio' },
  { patron: /^\/agenda$/, etiqueta: 'Agenda' },
  { patron: /^\/turnos\/nuevo$/, etiqueta: 'Nuevo turno' },
  { patron: /^\/pacientes$/, etiqueta: 'Pacientes' },
  { patron: /^\/pacientes\/nuevo$/, etiqueta: 'Alta de paciente' },
  { patron: /^\/pacientes\/[^/]+\/historial\/nueva$/, etiqueta: 'Nueva nota clínica' },
  { patron: /^\/pacientes\/[^/]+\/historial\/[^/]+$/, etiqueta: 'Nota clínica' },
  { patron: /^\/pacientes\/[^/]+\/historial$/, etiqueta: 'Historial clínico' },
  { patron: /^\/pacientes\/[^/]+$/, etiqueta: 'Ficha de paciente' },
  { patron: /^\/cobros$/, etiqueta: 'Cobros' },
  { patron: /^\/atenciones$/, etiqueta: 'Atenciones' },
  { patron: /^\/facturacion$/, etiqueta: 'Facturación' },
  { patron: /^\/facturacion\/liquidacion$/, etiqueta: 'Liquidación OS' },
  { patron: /^\/informes$/, etiqueta: 'Informes' },
  { patron: /^\/ajustes$/, etiqueta: 'Ajustes' },
  { patron: /^\/ajustes\/firmas$/, etiqueta: 'Ajustes — Firmas' },
  { patron: /^\/ajustes\/integraciones$/, etiqueta: 'Ajustes — Integraciones' },
  { patron: /^\/ajustes\/obras-sociales$/, etiqueta: 'Ajustes — Obras sociales' },
  { patron: /^\/ajustes\/suscripcion$/, etiqueta: 'Ajustes — Suscripción' },
  { patron: /^\/suscripcion\/resultado$/, etiqueta: 'Resultado de suscripción' },
]

function seccionDeRuta(pathname: string): string {
  return SECCIONES.find((s) => s.patron.test(pathname))?.etiqueta ?? 'Otra'
}

type ContextoUsuario = { nombre: string; email: string }

export default function ChatSoporte() {
  const pathname = usePathname()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [abierto, setAbierto] = useState(false)

  const contextoRef = useRef<ContextoUsuario | null>(null)
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname
  // Última sección efectivamente mandada — solo para el gate del efecto de
  // ruta de más abajo (dos rutas distintas, ej. dos fichas de paciente,
  // pueden caer en la misma sección). 'klia-chat-ready' y la carga del
  // perfil propio siempre mandan, sin pasar por este gate.
  const ultimaSeccionRef = useRef<string | null>(null)

  function enviarContexto() {
    const win = iframeRef.current?.contentWindow
    const contexto = contextoRef.current
    if (!win || !contexto) return
    const seccion = seccionDeRuta(pathnameRef.current ?? '')
    win.postMessage(
      { type: 'klia-chat-context', nombre: contexto.nombre, email: contexto.email, seccion },
      CHAT_ORIGIN
    )
    ultimaSeccionRef.current = seccion
  }

  // Nombre y email del usuario autenticado (si es colaboradora, los suyos
  // propios: profiles está keyeado por el id de cada cuenta, nunca por el
  // terapeuta_id efectivo — mismo patrón que AppShell.tsx usa para mostrar
  // su nombre en el sidebar).
  useEffect(() => {
    const supabase = createClient()
    let cancelado = false
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (cancelado || !user) return
      const { data: perfil } = await supabase.from('profiles').select('nombre, apellido').eq('id', user.id).single()
      if (cancelado) return
      contextoRef.current = {
        nombre: perfil ? `${perfil.nombre} ${perfil.apellido}`.trim() : '',
        email: user.email ?? '',
      }
      enviarContexto()
    })
    return () => { cancelado = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // En cada cambio de SECCIÓN (no de ruta cruda — dos rutas distintas
  // pueden mapear a la misma sección, ej. dos fichas de paciente). Si el
  // widget todavía no mandó 'klia-chat-ready', el postMessage simplemente no
  // tiene quién lo escuche del otro lado todavía; como enviarContexto() solo
  // actualiza ultimaSeccionRef cuando de verdad encuentra el iframe/contexto
  // listos, el próximo cambio de sección (o el propio 'ready') lo reintenta.
  useEffect(() => {
    if (seccionDeRuta(pathname ?? '') === ultimaSeccionRef.current) return
    enviarContexto()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== CHAT_ORIGIN) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'klia-chat-ready') {
        enviarContexto()
      } else if (data.type === 'klia-chat' && typeof data.open === 'boolean') {
        setAbierto(data.open)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <iframe
      ref={iframeRef}
      src={CHAT_SRC}
      title="Chat de soporte"
      className={cn(
        // z-[54]: debajo del backdrop de SlideOver (z-[55]) y de
        // ConfirmDialog (z-[65]) — nunca tapa un panel ni un confirm que se
        // abra por encima.
        'fixed z-[54] border-0 bg-transparent transition-[width,height,inset] duration-200',
        abierto
          ? 'inset-0 w-screen h-screen sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[380px] sm:h-[640px] sm:max-h-[calc(100vh-40px)]'
          : 'bottom-5 right-5 w-[72px] h-[72px]'
      )}
    />
  )
}
