// Formatea los textos crudos de modulos_config.limite_por_plan (ej. "1 Sede",
// "Sedes Ilimitadas", "30 recordatorios WhatsApp/mes") al estilo del diseño
// ("1 sede", "Ilimitadas", "30 por mes"). Nunca modifica la base — si un texto
// no matchea ningún patrón conocido, se devuelve tal cual.
export function formatearLimite(raw: string): string {
  const ilimitado = raw.match(/^Sedes?\s+Ilimitad[oa]s?$/i)
  if (ilimitado) return 'Ilimitadas'

  const sede = raw.match(/^(\d+)\s+Sedes?$/i)
  if (sede) return `${sede[1]} ${Number(sede[1]) === 1 ? 'sede' : 'sedes'}`

  const porMes = raw.match(/^(\d+)\s+.+\/mes$/i)
  if (porMes) return `${porMes[1]} por mes`

  return raw
}
