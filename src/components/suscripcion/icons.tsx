// Iconos SVG del diseño "Planes y Checkout" — nunca Material Symbols (ver
// PASO 2 del rediseño). Paths copiados tal cual del mockup para precisión
// pixel-perfect.

export function IconCheck({ size = 17 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export function IconClose({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="2" fill="none">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function IconChevronDown({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="2" fill="none">
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

export function IconChevronLeft({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="2" fill="none">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  )
}

export function IconAlertTriangle({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.9" fill="none">
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  )
}

export function IconCard({ size = 17 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.8" fill="none">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </svg>
  )
}

export function IconLock({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.8" fill="none">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

export function IconCalendar({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.8" fill="none">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}

export function IconRetry({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.9" fill="none">
      <path d="M20 11a8 8 0 0 0-14-4L4 9" />
      <path d="M4 4v5h5" />
      <path d="M4 13a8 8 0 0 0 14 4l2-2" />
      <path d="M20 20v-5h-5" />
    </svg>
  )
}

export function IconRibbon({ size = 13 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" fill="currentColor" strokeWidth="1.5">
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
    </svg>
  )
}

// Ícono por plan (slug) — mostrado en el círculo .pi de las cards, del resumen
// de checkout y de la tabla comparativa. Esencial: círculo concéntrico.
// Profesional: diamante. Premium: estrella/corona.
export function PlanIcon({ slug, size = 20 }: { slug: string; size?: number }) {
  if (slug === 'premium') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round">
        <path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z" />
      </svg>
    )
  }
  if (slug === 'profesional') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round">
        <path d="M12 3l9 5-9 5-9-5z" />
        <path d="M3 13l9 5 9-5" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}
