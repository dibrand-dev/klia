import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { format } from 'date-fns'
import { toZonedTime } from 'date-fns-tz'
import { ARGENTINA_TZ } from '@/lib/timezone'
import { resolverTipoReserva } from '@/lib/booking/resolver-tipo'
import { calcularSlotsLibres, GoogleAvailabilityError } from '@/lib/booking/slots'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' }) } }
  )
}

function pad(n: number) { return String(n).padStart(2, '0') }

async function getAvailableSlots(
  slug: string,
  fecha: string,  // YYYY-MM-DD
  tipo: string,
  sedeId?: string | null,
  tipoTurnoId?: string | null,
): Promise<string[] | { error: 'tipo_invalido' }> {
  const db = serviceClient()

  const { data: profile } = await db
    .from('profiles')
    .select('id, plan, agenda_hora_inicio, agenda_hora_fin, horarios_por_dia, booking_duracion_sesion, booking_duracion_entrevista, booking_precio_sesion, booking_precio_entrevista, booking_sesion_visible, booking_entrevista_visible, booking_moneda, booking_tiempo_entre, booking_anticipacion_minutos, booking_activo, feriados_nacionales, feriados_provinciales, feriados_trabajar_si_confirmado, provincia')
    .eq('booking_slug', slug)
    .single()

  if (!profile || !profile.booking_activo) return []

  // Validar la sede ANTES de resolver el tipo — si viene sede_id (y es una
  // sede activa real de este profesional), la fuente de franjas horarias es
  // horarios_sucursal en vez de profiles.horarios_por_dia, y el id validado
  // es el que se usa para la regla de negocio tipo↔sede en resolverTipoReserva.
  // Sin sede_id (profesional con 1 sola sede, o llamada legacy) el
  // comportamiento es exactamente el de siempre, sin ningún cambio.
  let sedeValidada: { id: string } | null = null
  if (sedeId) {
    const { data: sede } = await db
      .from('sucursales')
      .select('id')
      .eq('id', sedeId)
      .eq('terapeuta_id', profile.id)
      .eq('activo', true)
      .maybeSingle()
    sedeValidada = sede
  }

  const tipoResuelto = await resolverTipoReserva(db, profile, tipo, tipoTurnoId, sedeValidada?.id ?? null)
  if ('error' in tipoResuelto) return tipoResuelto

  const slots = await calcularSlotsLibres({
    profile,
    sede: sedeValidada,
    fecha,
    duracionMin: tipoResuelto.duracion,
  })

  // Mismo formato de respuesta de siempre: array de "HH:mm" en hora ART.
  return slots.map((s) => format(toZonedTime(s.inicio, ARGENTINA_TZ), 'HH:mm'))
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const slug = searchParams.get('slug') ?? ''
  const fecha = searchParams.get('fecha') ?? ''
  const tipo = searchParams.get('tipo') ?? 'sesion'
  const view = searchParams.get('view') ?? 'dia'
  const sedeId = searchParams.get('sede_id') || null
  const tipoTurnoId = searchParams.get('tipo_turno_id') || null

  if (!slug || !fecha) {
    return NextResponse.json({ error: 'slug y fecha requeridos' }, { status: 400 })
  }

  // Month view: YYYY-MM
  if (view === 'mes') {
    const [y, m] = fecha.split('-').map(Number)
    if (!y || !m) return NextResponse.json({ availableDays: [] })

    const daysInMonth = new Date(y, m, 0).getDate()
    const today = toZonedTime(new Date(), ARGENTINA_TZ)
    const todayDateStr = format(today, 'yyyy-MM-dd')

    const results = await Promise.all(
      Array.from({ length: daysInMonth }, (_, i) => i + 1).map(async (day) => {
        const dayStr = `${y}-${pad(m)}-${pad(day)}`
        if (dayStr < todayDateStr) return null
        try {
          const slots = await getAvailableSlots(slug, dayStr, tipo, sedeId, tipoTurnoId)
          if ('error' in slots) return null
          return slots.length > 0 ? day : null
        } catch (err) {
          if (err instanceof GoogleAvailabilityError) return null
          throw err
        }
      })
    )

    return NextResponse.json({ availableDays: results.filter(Boolean) })
  }

  // Day view: YYYY-MM-DD
  try {
    const slots = await getAvailableSlots(slug, fecha, tipo, sedeId, tipoTurnoId)
    if ('error' in slots) {
      return NextResponse.json({ error: slots.error }, { status: 400 })
    }
    return NextResponse.json({ slots })
  } catch (err) {
    if (err instanceof GoogleAvailabilityError) {
      return NextResponse.json({ error: err.message }, { status: 503 })
    }
    throw err
  }
}
