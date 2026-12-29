// Metadata puramente presentacional por plan público (tagline del diseño,
// igual al copy que ya existía en PLANES_STATIC) — nunca precios, límites ni
// features, que siempre salen de `planes`/`modulos_config` en Supabase.
export const PLAN_TAGLINE: Record<string, string> = {
  esencial: 'Para profesionales que empiezan',
  profesional: 'Para la práctica en crecimiento',
  premium: 'Para consultorios exigentes',
}

export const PLAN_NOMBRE: Record<string, string> = {
  esencial: 'Esencial',
  profesional: 'Profesional',
  premium: 'Premium',
}
