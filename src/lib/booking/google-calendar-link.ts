// Armado de la URL "Agregar a Google Calendar" (acción TEMPLATE) — compartido
// entre la pantalla de confirmación de la reserva pública (StepConfirmacion)
// y el mail de confirmación (finalizar-reserva.ts). No es el mismo generador
// que usa el módulo de webinars (src/lib/webinars/calendario.ts) — ese es
// independiente, no tocar.
export function buildGCalUrl(params: {
  title: string
  start: string // ISO 8601, UTC (Date#toISOString())
  end: string   // ISO 8601, UTC (Date#toISOString())
  details: string
  location?: string
}): string {
  const fmt = (s: string) => s.replace(/[-:]/g, '').replace('.000Z', 'Z')
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: `${fmt(params.start)}/${fmt(params.end)}`,
    details: params.details,
    ...(params.location ? { location: params.location } : {}),
  })
  return `https://calendar.google.com/calendar/render?${q}`
}
