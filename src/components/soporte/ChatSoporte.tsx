'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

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

// Módulo, no por instancia — mismo patrón que src/lib/zoho-salesiq.ts: un
// solo hook de `ready` para todo el árbol, nunca uno por componente.
let readyHookInstalado = false

// Pasa el contexto del visitante al widget de Zoho SalesIQ. Nunca el
// pathname, el título, la query ni ningún dato de paciente — solo la
// etiqueta fija de SECCIONES.
export default function ChatSoporte() {
  const pathname = usePathname()
  const contextoRef = useRef<ContextoUsuario | null>(null)
  const pathnameRef = useRef(pathname)
  pathnameRef.current = pathname
  const ultimaSeccionRef = useRef<string | null>(null)

  function aplicarContexto() {
    if (typeof window === 'undefined') return
    const visitor = window.$zoho?.salesiq?.visitor
    const contexto = contextoRef.current
    if (!visitor || !contexto) return
    const seccion = seccionDeRuta(pathnameRef.current ?? '')
    if (contexto.nombre) visitor.name(contexto.nombre)
    if (contexto.email) visitor.email(contexto.email)
    visitor.info({ 'Sección': seccion })
    if (seccion !== ultimaSeccionRef.current) {
      visitor.customaction(`Sección: ${seccion}`)
      ultimaSeccionRef.current = seccion
    }
  }

  // Encadena el `ready` previo sin pisarlo (ej. el stub no-op del propio
  // layout, o un hook instalado por otra parte de la app) — mismo patrón
  // que instalarReadyHook() en zoho-salesiq.ts. Si Zoho ya cargó (floatbutton
  // ya existe), el `ready` real ya se disparó en el pasado y no va a volver
  // a llamarse — en ese caso se aplica directo, sin esperarlo.
  function instalarReadyHook() {
    if (readyHookInstalado || typeof window === 'undefined') return
    readyHookInstalado = true

    window.$zoho = window.$zoho ?? {}
    window.$zoho.salesiq = window.$zoho.salesiq ?? {}

    const readyPrevio = window.$zoho.salesiq.ready
    window.$zoho.salesiq.ready = () => {
      readyPrevio?.()
      aplicarContexto()
    }

    if (window.$zoho.salesiq.floatbutton) aplicarContexto()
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
      instalarReadyHook()
      aplicarContexto()
    })
    return () => { cancelado = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // En cada cambio de SECCIÓN (no de ruta cruda — dos rutas distintas
  // pueden mapear a la misma sección, ej. dos fichas de paciente).
  useEffect(() => {
    if (seccionDeRuta(pathname ?? '') === ultimaSeccionRef.current) return
    instalarReadyHook()
    aplicarContexto()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  return null
}
