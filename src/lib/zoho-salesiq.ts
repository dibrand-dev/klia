// Oculta/muestra la burbuja flotante de Zoho SalesIQ (cargada solo en
// src/app/(dashboard)/layout.tsx) mientras hay un SlideOver abierto, para
// que no tape el footer (botones de acción) de slides angostos.
//
// Contador de slides apilados: la burbuja recién vuelve a mostrarse cuando
// no queda ninguno abierto (ver ocultarBurbujaChat/mostrarBurbujaChat).
//
// Tolerante a que el script de Zoho todavía no haya cargado, o a que nunca
// llegue a cargar (ej. bloqueado por un adblock) — nunca lanza. Si todavía
// no cargó, encadena con $zoho.salesiq.ready (asignación, no llamada — así
// es como Zoho documenta este hook) para aplicar el estado correcto en
// cuanto el widget esté listo, sin pisar un `ready` que ya hubiera puesto
// otra cosa (ej. el stub no-op del propio layout).
let slidesAbiertos = 0
let readyHookInstalado = false

function aplicarVisibilidad(): void {
  const floatbutton = typeof window !== 'undefined' ? window.$zoho?.salesiq?.floatbutton : undefined
  if (!floatbutton) return // todavía no cargó (o nunca cargó) — si llega a cargar, el hook de ready vuelve a aplicar
  floatbutton.visible(slidesAbiertos > 0 ? 'hide' : 'show')
}

function instalarReadyHook(): void {
  if (readyHookInstalado || typeof window === 'undefined') return
  readyHookInstalado = true

  window.$zoho = window.$zoho ?? {}
  window.$zoho.salesiq = window.$zoho.salesiq ?? {}

  const readyPrevio = window.$zoho.salesiq.ready
  window.$zoho.salesiq.ready = () => {
    readyPrevio?.()
    aplicarVisibilidad() // recién acá existe floatbutton — aplica el contador actual, no uno viejo
  }
}

export function ocultarBurbujaChat(): void {
  slidesAbiertos++
  instalarReadyHook()
  aplicarVisibilidad()
}

export function mostrarBurbujaChat(): void {
  slidesAbiertos = Math.max(0, slidesAbiertos - 1)
  aplicarVisibilidad()
}

// Solo para tests — evita que una corrida pise el estado de otra.
export function resetParaTests(): void {
  slidesAbiertos = 0
  readyHookInstalado = false
}
