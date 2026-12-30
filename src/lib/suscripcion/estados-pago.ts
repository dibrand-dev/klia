// Estados de un payment de Mercado Pago, agrupados por lo que significan para
// una suscripción. Los pendientes no están en ninguno de los dos grupos.

// Un pago devuelto o en disputa también se cobró: el rechazo que venga después
// es de una renovación, no del primer cobro.
export const ESTADOS_COBRADOS = ['approved', 'refunded', 'charged_back', 'in_mediation']
export const ESTADOS_FALLIDOS = ['rejected', 'cancelled']

export const esCobrado = (estado: string) => ESTADOS_COBRADOS.includes(estado)
export const esFallido = (estado: string) => ESTADOS_FALLIDOS.includes(estado)
