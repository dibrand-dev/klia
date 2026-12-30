// Red de seguridad del callback de login: handle_new_user ya crea la cuenta con
// su trial, así que solo corresponde iniciarlo si nunca se cargó. Una cuenta que
// ya pasó por otro estado (activa, bloqueada, cancelada, eliminada) puede tener
// trial_fin nulo y no por eso recibe un trial nuevo.
export function debeIniciarTrial(
  profile: { trial_fin: string | null; plan: string | null; estado_cuenta: string | null } | null,
): boolean {
  if (!profile) return true
  if (profile.trial_fin || profile.plan === 'bonificado') return false
  return !profile.estado_cuenta || profile.estado_cuenta === 'trial'
}
