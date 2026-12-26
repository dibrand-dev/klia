// Handler compartido de GET /api/osde/fhir/Slot y /api/osde/fhir/r4/Slot —
// un solo cuerpo, reexportado por los dos route.ts (cada uno necesita su
// propio export const runtime/dynamic/fetchCache, eso sí, por ser config de
// route segment).

import { NextResponse, type NextRequest } from 'next/server'
import { requireOsdeAuth } from '@/lib/osde/guard'
import { getOsdeConfig } from '@/lib/osde/config'
import { serviceClient } from '@/lib/supabase/service'
import { apellidoNombre, isoArtConMs } from '@/lib/osde/fhir-helpers'
import { CUIT_RE, UUID_RE } from '@/lib/osde/insertarturno-parse'
import { parseParametrosSlot, buildFhirSlotOperationOutcome, construirBundleSlot, type SlotParaBundle } from '@/lib/osde/fhir-slot-parse'

function conNoStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function badRequestFhir(mensaje: string): NextResponse {
  return conNoStore(NextResponse.json(buildFhirSlotOperationOutcome(mensaje), { status: 400 }))
}

function bundleVacio(pathname: string, searchParams: URLSearchParams): NextResponse {
  return conNoStore(
    NextResponse.json({
      resourceType: 'Bundle',
      meta: { versionId: '1', lastUpdated: isoArtConMs(new Date()) },
      type: 'searchset',
      total: 0,
      link: [{ relation: 'self', url: `${pathname}?${searchParams.toString()}` }],
    }),
  )
}

// Id de Schedule estable por profesional+sucursal — sin tabla propia para
// esto, se compone determinísticamente. Ver "cómo armé el id de Schedule"
// en el resumen entregado al usuario.
function construirScheduleId(profesionalId: string, sucursalId: string): string {
  return `${profesionalId}-${sucursalId}`
}

export async function handleGetSlot(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = requireOsdeAuth(req)
    if (!auth.ok) return conNoStore(auth.response)

    const { pathname, searchParams } = req.nextUrl
    const parseo = parseParametrosSlot(searchParams)
    if (!parseo.ok) return badRequestFhir(parseo.mensaje)
    const params = parseo.datos

    // Formato inválido de CUIT/uuid, o Organization/Practitioner con CUITs
    // distintos (acá siempre son el mismo prestador directo) → no es un 400
    // (la spec no lo pide), es "no matchea nada" — mismo criterio que
    // disponibilidades/insertarturno: mismatch de negocio nunca es error.
    if (!CUIT_RE.test(params.cuit) || !CUIT_RE.test(params.cuitPractitioner) || !UUID_RE.test(params.sucursalId)) {
      return bundleVacio(pathname, searchParams)
    }
    if (params.cuit !== params.cuitPractitioner) {
      return bundleVacio(pathname, searchParams)
    }

    const db = serviceClient()
    const { vrHabilitado, slotMaxCount } = await getOsdeConfig()

    const { data: osdeProfesional, error: errProf } = await db
      .from('osde_profesionales')
      .select('profesional_id, prefijo')
      .eq('cuit', params.cuit)
      .eq('habilitado', true)
      .maybeSingle()
    if (errProf) throw new Error('No se pudo leer osde_profesionales')
    if (!osdeProfesional) return bundleVacio(pathname, searchParams)
    const profesionalId = osdeProfesional.profesional_id

    const { data: osdeSucursal, error: errSuc } = await db
      .from('osde_sucursales')
      .select('sucursal_id')
      .eq('profesional_id', profesionalId)
      .eq('sucursal_id', params.sucursalId)
      .eq('habilitado', true)
      .maybeSingle()
    if (errSuc) throw new Error('No se pudo leer osde_sucursales')
    if (!osdeSucursal) return bundleVacio(pathname, searchParams)

    const { data: sucursalReal, error: errSucReal } = await db
      .from('sucursales')
      .select('direccion')
      .eq('id', params.sucursalId)
      .eq('activo', true)
      .maybeSingle()
    if (errSucReal) throw new Error('No se pudo leer sucursales')
    if (!sucursalReal) return bundleVacio(pathname, searchParams)

    // serviceCategory/specialty: TODOS los planes/especialidades habilitados
    // del profesional — este endpoint no recibe un plan/specialty puntual a
    // pedir, a diferencia de disponibilidades.
    const { data: planesProf, error: errPlanes } = await db
      .from('osde_profesional_planes')
      .select('plan_prefijo, plan_nombre')
      .eq('profesional_id', profesionalId)
    if (errPlanes) throw new Error('No se pudo leer osde_profesional_planes')

    const { data: profEspecialidades, error: errProfEsp } = await db
      .from('osde_profesional_especialidades')
      .select('codigo_osde')
      .eq('profesional_id', profesionalId)
    if (errProfEsp) throw new Error('No se pudo leer osde_profesional_especialidades')
    const codigosOsde = (profEspecialidades ?? []).map((p) => p.codigo_osde)
    const { data: especialidadesRows, error: errEsp } = codigosOsde.length
      ? await db.from('osde_especialidades').select('codigo_osde').in('codigo_osde', codigosOsde).eq('activo', true).order('codigo_osde', { ascending: true })
      : { data: [], error: null }
    if (errEsp) throw new Error('No se pudo leer osde_especialidades')

    const serviceCategory = (planesProf ?? [])
      // plan_nombre es nullable — sin él no hay forma de armar "<prefijo>
      // <nombre>" sin que salga basura tipo "2 null"; se omite esa fila.
      .filter((p): p is { plan_prefijo: string; plan_nombre: string } => !!p.plan_nombre)
      .map((p) => ({ coding: [{ system: 'https://osde.com.ar/plan', code: `${p.plan_prefijo} ${p.plan_nombre}` }] }))
    const specialty = (especialidadesRows ?? []).map((e) => ({ coding: [{ system: 'http://osde.com.ar/especialidad', code: String(e.codigo_osde) }] }))

    const scheduleId = construirScheduleId(profesionalId, params.sucursalId)

    let scheduleResource: Record<string, unknown> | null = null
    let practitionerResource: Record<string, unknown> | null = null
    let locationResource: Record<string, unknown> | null = null

    if (params.includes.length > 0) {
      const { data: profile, error: errProfile } = await db.from('profiles').select('nombre, apellido').eq('id', profesionalId).single()
      if (errProfile || !profile) throw new Error('No se pudo leer profiles')
      const nombreCompleto = apellidoNombre(profile.apellido, profile.nombre)

      if (params.includes.includes('Slot:schedule')) {
        scheduleResource = {
          resourceType: 'Schedule',
          id: scheduleId,
          identifier: [{ system: 'http://example.org/scheduleid', value: scheduleId }],
          active: true,
          actor: [{ reference: `Location/${params.sucursalId}` }, { reference: `Practitioner/${params.cuit}`, display: nombreCompleto }],
        }
      }
      if (params.includes.includes('Schedule:actor:Practitioner')) {
        practitionerResource = {
          resourceType: 'Practitioner',
          id: params.cuit,
          identifier: [{ system: 'http://osde.com.ar/prestador', value: params.cuit }],
          name: [{ text: nombreCompleto }],
        }
      }
      if (params.includes.includes('Schedule:actor:Location')) {
        locationResource = {
          resourceType: 'Location',
          id: params.sucursalId,
          identifier: [{ system: 'http://osde.com.ar/consultorio', value: params.sucursalId }],
          address: { text: sucursalReal.direccion ?? '' },
          managingOrganization: { reference: 'Organization/1', display: 'OSDE' },
        }
      }
    }

    // VR fuera de alcance mientras osde_vr_habilitado sea false — mismo
    // flag que el resto del módulo, no una regla nueva.
    const modalidadesPermitidas = vrHabilitado ? ['AMB', 'VR'] : ['AMB']
    const ahora = new Date()
    const ahoraIso = isoArtConMs(ahora)

    if (params.modo === 'por_id') {
      const { data: slotRow, error: errSlot } = await db
        .from('osde_slots')
        .select('id, inicio, fin')
        .eq('id', params.id)
        .eq('profesional_id', profesionalId)
        .eq('sucursal_id', params.sucursalId)
        .eq('estado', 'libre')
        .in('modalidad', modalidadesPermitidas)
        .gt('inicio', ahora.toISOString())
        .maybeSingle()
      if (errSlot) throw new Error('No se pudo leer osde_slots')

      const slots: SlotParaBundle[] = slotRow
        ? [{ id: slotRow.id, inicio: slotRow.inicio, fin: slotRow.fin, scheduleId, serviceCategory, specialty }]
        : []

      return conNoStore(
        NextResponse.json(
          construirBundleSlot({
            pathname,
            originalSearchParams: searchParams,
            slots,
            hayMasPaginas: false,
            offset: 0,
            count: 1,
            includes: params.includes,
            scheduleResource,
            practitionerResource,
            locationResource,
            ahoraIso,
            isoConMs: isoArtConMs,
          }),
        ),
      )
    }

    // modo 'busqueda' — pagina por (profesional_id, sucursal_id, inicio)
    // WHERE estado='libre' (índice ya aplicado en staging). Pide una fila
    // de más (count+1) para saber si hay siguiente página sin un segundo
    // query de COUNT.
    const countEfectivo = Math.min(params.count, slotMaxCount)
    let query = db
      .from('osde_slots')
      .select('id, inicio, fin')
      .eq('profesional_id', profesionalId)
      .eq('sucursal_id', params.sucursalId)
      .eq('estado', 'libre')
      .in('modalidad', modalidadesPermitidas)
      .gt('inicio', ahora.toISOString())

    query = params.startDesdeOperador === 'gte' ? query.gte('inicio', params.startDesde) : query.gt('inicio', params.startDesde)
    query = params.startHastaOperador === 'lte' ? query.lte('inicio', params.startHasta) : query.lt('inicio', params.startHasta)
    query = query.order('inicio', { ascending: true }).range(params.offset, params.offset + countEfectivo)

    const { data: slotsRows, error: errSlots } = await query
    if (errSlots) throw new Error('No se pudo leer osde_slots')

    const filas = slotsRows ?? []
    const hayMasPaginas = filas.length > countEfectivo
    const pagina = hayMasPaginas ? filas.slice(0, countEfectivo) : filas
    const slots: SlotParaBundle[] = pagina.map((s) => ({ id: s.id, inicio: s.inicio, fin: s.fin, scheduleId, serviceCategory, specialty }))

    return conNoStore(
      NextResponse.json(
        construirBundleSlot({
          pathname,
          originalSearchParams: searchParams,
          slots,
          hayMasPaginas,
          offset: params.offset,
          count: countEfectivo,
          includes: params.includes,
          scheduleResource,
          practitionerResource,
          locationResource,
          ahoraIso,
          isoConMs: isoArtConMs,
        }),
      ),
    )
  } catch {
    console.error('[osde/fhir/Slot] error inesperado')
    return conNoStore(new NextResponse(null, { status: 500 }))
  }
}
