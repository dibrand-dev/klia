import { createClient } from '@supabase/supabase-js'
import dynamicImport from 'next/dynamic'
import Image from 'next/image'
import { puedeUsarTiposTurno, puedeUsarWhatsApp } from '@/lib/modulos'
import { matriculasParaMostrar, tieneMatriculaVerificada, type MatriculaParaMostrar } from '@/lib/matriculas-publicas'
import { leerCredencialesMp } from '@/lib/mp-credenciales'
import { COLUMNAS_PROFILE } from '@/lib/profile-columnas'

export const dynamic = 'force-dynamic'

const BookingClient = dynamicImport(
  () => import('@/components/booking/BookingClient'),
  { ssr: false }
)

export type ProfileData = {
  id: string
  nombre: string
  apellido: string
  especialidad: string | null
  matricula: string | null
  matriculas: MatriculaParaMostrar[]
  matriculaVerificada: boolean
  avatar_url: string | null
  booking_slug: string
  booking_bio: string | null
  booking_duracion_sesion: number
  booking_duracion_entrevista: number
  booking_tiempo_entre: number
  booking_anticipacion_minutos: number
  booking_modalidades: string[]
  booking_precio_sesion: number | null
  booking_precio_entrevista: number | null
  booking_sesion_visible: boolean
  booking_entrevista_visible: boolean
  booking_moneda: string
  booking_requiere_pago: boolean
  booking_requiere_dni: boolean
  booking_requiere_fecha_nacimiento: boolean
  mp_conectado: boolean
  transferencia_banco: string | null
  transferencia_alias: string | null
  transferencia_titular: string | null
  email: string | null
  telefono: string | null
  colaboradorasEmails: string[]
  terminologia: 'sesion' | 'consulta'
  obrasSociales: { id: string; nombre: string }[]
  sedes: SedePublica[]
  tiposPropios: TipoPropioPublico[]
  /** puedeUsarWhatsApp() ya resuelto server-side — oculta el opt-in de recordatorios por WhatsApp (plan Gratis). */
  mostrarRecordatorioWhatsapp: boolean
}

export type SedePublica = {
  id: string
  nombre: string
  direccion: string | null
  es_online: boolean
  color: string
}

export type TipoPropioPublico = {
  id: string
  nombre: string
  descripcion: string | null
  duracion_min: number
  precio: number | null
  moneda: string
  sucursalIds: string[]
}

async function getProfile(slug: string): Promise<ProfileData | null> {
  console.log('🔵 BOOKING: slug recibido:', slug)

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' }) } }
  )

  const { data, error } = await supabase
    .from('profiles')
    .select(COLUMNAS_PROFILE)
    .eq('booking_slug', slug)
    .eq('booking_activo', true)
    .single()

  console.log('🔵 BOOKING: error:', JSON.stringify(error))
  console.log('🔵 BOOKING: data keys:', data ? Object.keys(data).join(', ') : 'null')

  if (error || !data) {
    console.log('🔵 BOOKING: profile encontrado: no')
    return null
  }

  console.log('🔵 BOOKING: profile encontrado: sí')

  const { data: obrasSociales } = await supabase
    .from('profesional_obras_sociales')
    .select('id, nombre')
    .eq('terapeuta_id', data.id)
    .eq('activa', true)
    .order('nombre')

  const { data: matriculasRaw } = await supabase
    .from('profesional_matriculas')
    .select('tipo, numero, habilitada, verificada')
    .eq('profesional_id', data.id)

  const { data: colaboradoras } = await supabase
    .from('colaboradores')
    .select('colaborador_id')
    .eq('profesional_id', data.id)
    .eq('activo', true)
    .eq('invitacion_aceptada', true)

  const colaboradorIds = (colaboradoras ?? []).map((c) => c.colaborador_id)
  const { data: perfilesColaboradoras } = colaboradorIds.length > 0
    ? await supabase.from('profiles').select('email').in('id', colaboradorIds)
    : { data: [] as { email: string | null }[] }

  const { data: sucursales } = await supabase
    .from('sucursales')
    .select('id, nombre, direccion, es_online, color')
    .eq('terapeuta_id', data.id)
    .eq('activo', true)
    .order('orden')

  let tiposPropios: TipoPropioPublico[] = []
  if (await puedeUsarTiposTurno(supabase, data.plan ?? '')) {
    const { data: tipos } = await supabase
      .from('tipos_turno')
      .select('id, nombre, descripcion, duracion_min, precio, moneda')
      .eq('terapeuta_id', data.id)
      .eq('activo', true)
      .eq('visible_en_booking', true)
      .order('orden')

    const tipoIds = (tipos ?? []).map((t) => t.id)
    const sucursalIdsPorTipo: Record<string, string[]> = {}
    if (tipoIds.length > 0) {
      const { data: asignaciones } = await supabase
        .from('tipos_turno_sucursales')
        .select('tipo_turno_id, sucursal_id')
        .in('tipo_turno_id', tipoIds)
      for (const a of asignaciones ?? []) {
        (sucursalIdsPorTipo[a.tipo_turno_id] ??= []).push(a.sucursal_id)
      }
    }

    tiposPropios = (tipos ?? []).map((t) => ({ ...t, sucursalIds: sucursalIdsPorTipo[t.id] ?? [] }))
  }

  const mostrarRecordatorioWhatsapp = await puedeUsarWhatsApp(supabase, data.id)

  return {
    id: data.id,
    nombre: data.nombre ?? '',
    apellido: data.apellido ?? '',
    especialidad: data.especialidad ?? null,
    matricula: data.matricula ?? null,
    matriculas: matriculasParaMostrar(matriculasRaw ?? []),
    matriculaVerificada: tieneMatriculaVerificada(matriculasRaw ?? []),
    avatar_url: data.avatar_url ?? null,
    booking_slug: data.booking_slug ?? slug,
    booking_bio: data.booking_bio ?? null,
    booking_duracion_sesion: data.booking_duracion_sesion ?? 50,
    booking_duracion_entrevista: data.booking_duracion_entrevista ?? 30,
    booking_tiempo_entre: data.booking_tiempo_entre ?? 10,
    booking_anticipacion_minutos: data.booking_anticipacion_minutos ?? 60,
    booking_modalidades: data.booking_modalidades ?? ['presencial'],
    booking_precio_sesion: data.booking_precio_sesion ?? null,
    booking_precio_entrevista: data.booking_precio_entrevista ?? null,
    booking_sesion_visible: data.booking_sesion_visible ?? true,
    booking_entrevista_visible: data.booking_entrevista_visible ?? true,
    booking_moneda: data.booking_moneda ?? 'ARS',
    booking_requiere_pago: data.booking_requiere_pago ?? true,
    booking_requiere_dni: data.booking_requiere_dni ?? false,
    booking_requiere_fecha_nacimiento: data.booking_requiere_fecha_nacimiento ?? false,
    mp_conectado: !!(await leerCredencialesMp(data.id)),
    transferencia_banco: data.transferencia_banco ?? null,
    transferencia_alias: data.transferencia_alias ?? null,
    transferencia_titular: data.transferencia_titular ?? null,
    email: data.email ?? null,
    telefono: data.telefono ?? null,
    colaboradorasEmails: (perfilesColaboradoras ?? []).map(p => p.email).filter((e): e is string => !!e),
    terminologia: (data.terminologia ?? 'sesion') as 'sesion' | 'consulta',
    obrasSociales: obrasSociales ?? [],
    sedes: sucursales ?? [],
    tiposPropios,
    mostrarRecordatorioWhatsapp,
  }
}

export default async function BookingPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const profile = await getProfile(slug)

  if (!profile) {
    return (
      <html lang="es-AR">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Perfil no disponible — KLIA</title>
          <style>{`
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
            *, *::before, *::after { box-sizing: border-box; }
            body { margin: 0; background: #FAFBFC; font-family: Inter, system-ui, sans-serif; }
          `}</style>
        </head>
        <body>
          <div style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '32px 20px',
            background: '#FAFBFC',
          }}>
            <Image src="/logo.svg" alt="KLIA" width={90} height={30} priority />
            <div style={{
              marginTop: 48,
              background: '#fff',
              borderRadius: 20,
              border: '1px solid #E7E9EE',
              padding: '48px 40px',
              textAlign: 'center',
              maxWidth: 420,
              width: '100%',
              boxShadow: '0 1px 4px rgba(0,26,72,0.05), 0 8px 32px rgba(0,26,72,0.06)',
            }}>
              <div style={{
                width: 72, height: 72, borderRadius: 36,
                background: '#F1F3F6',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 24px',
                fontSize: 32,
              }}>🔒</div>
              <h1 style={{
                margin: '0 0 12px', fontSize: 22, fontWeight: 700,
                color: '#0B1220', letterSpacing: '-0.3px',
              }}>
                Perfil no disponible
              </h1>
              <p style={{
                margin: 0, fontSize: 15, color: '#5B6472', lineHeight: 1.6,
              }}>
                Este link de reserva no está activo en este momento. Por favor contactá directamente al profesional.
              </p>
            </div>
            <p style={{ marginTop: 32, fontSize: 13, color: '#AEB5C0' }}>
              Powered by <strong style={{ color: '#001a48' }}>KLIA</strong>
            </p>
          </div>
        </body>
      </html>
    )
  }

  return <BookingClient profile={profile} />
}
