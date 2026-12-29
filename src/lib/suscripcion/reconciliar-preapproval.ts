// Mismo shape (y misma opcionalidad) que el PreApprovalResponse del SDK en
// los dos campos que usa procesar/route.ts.
export type PreapprovalEncontrada = { id?: string; status?: string }

export type PreapprovalSearchResult = {
  id?: string
  status?: string
  date_created?: string
  external_reference?: string
  auto_recurring?: { transaction_amount?: number }
}

// Como external_reference no es único por intento (es el id del usuario, se
// repite en toda suscripción que haya tenido), solo se acepta el resultado de
// la búsqueda si es inequívoco: exactamente un preapproval authorized, con
// ese mismo external_reference (no se confía en que el query param de
// /preapproval/search ya haya filtrado del lado de MP), el mismo monto que
// se intentó cobrar ahora, creado en los últimos `ventanaMs` (5 minutos en el
// uso real). Cualquier otro caso (ninguno, o más de uno) se trata como "no se
// puede confirmar" — nunca se adivina.
export function seleccionarPreapprovalUnivoca(
  results: PreapprovalSearchResult[],
  monto: number,
  externalReference: string,
  ahora: number = Date.now(),
  ventanaMs: number = 5 * 60 * 1000,
): PreapprovalEncontrada | null {
  const candidatos = results.filter((r) =>
    r.status === 'authorized' &&
    r.external_reference === externalReference &&
    r.auto_recurring?.transaction_amount === monto &&
    !!r.date_created &&
    ahora - new Date(r.date_created).getTime() < ventanaMs,
  )

  if (candidatos.length !== 1) return null
  return { id: candidatos[0].id, status: candidatos[0].status }
}
