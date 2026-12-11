import { NextResponse, type NextRequest } from 'next/server'
import { requireOsdeAuth } from '@/lib/osde/guard'
import { osdeError, operationOutcome } from '@/lib/osde/errors'
import { getOsdeConfig } from '@/lib/osde/config'
import { serviceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MENSAJE_SIN_CONSULTORIOS = 'No se encontraron consultorios del prestador.'

function conNoStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

type SedeMerge = {
  id: string
  nombre: string
  direccion: string | null
  es_online: boolean
  telefono: string | null
  email: string | null
  codigo_postal: string | null
  ciudad: string | null
}

function buildTelecom(sede: SedeMerge): { system: string; value: string }[] | undefined {
  const telecom: { system: string; value: string }[] = []
  if (sede.telefono) telecom.push({ system: 'phone', value: sede.telefono })
  if (sede.email) telecom.push({ system: 'email', value: sede.email })
  return telecom.length > 0 ? telecom : undefined
}

function buildAddress(sede: SedeMerge, provincia: string | null): Record<string, unknown> {
  const address: Record<string, unknown> = { text: sede.nombre }
  if (sede.direccion) address.line = [sede.direccion]
  if (sede.ciudad) address.city = sede.ciudad
  if (provincia) address.state = provincia
  if (sede.codigo_postal) address.postalCode = sede.codigo_postal
  return address
}

export async function GET(req: NextRequest) {
  try {
    const auth = requireOsdeAuth(req)
    if (!auth.ok) return conNoStore(auth.response)

    const cuit = req.nextUrl.searchParams.get('practitioner.identifier')
    if (!cuit || !/^\d{11}$/.test(cuit)) {
      return conNoStore(operationOutcome(400, 'invalid', 'Identificador del prestador no válido.'))
    }

    const supabase = serviceClient()

    const { data: osdeProfesional } = await supabase
      .from('osde_profesionales')
      .select('profesional_id, cuit, prefijo')
      .eq('cuit', cuit)
      .eq('habilitado', true)
      .maybeSingle()

    if (!osdeProfesional) {
      return conNoStore(operationOutcome(404, 'not-found', MENSAJE_SIN_CONSULTORIOS))
    }

    const profesionalId = osdeProfesional.profesional_id

    if (!osdeProfesional.prefijo || !osdeProfesional.prefijo.trim()) {
      console.error('[osde/consultorios/PractitionerRole] falta prefijo del profesional')
      return conNoStore(osdeError(req, 500, 'Error interno'))
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('nombre, apellido, provincia')
      .eq('id', profesionalId)
      .single()

    if (!profile) {
      console.error('[osde/consultorios/PractitionerRole] profesional sin fila en profiles')
      return conNoStore(osdeError(req, 500, 'Error interno'))
    }

    const { vrHabilitado, providerCodigo } = await getOsdeConfig()

    // Sedes a publicar: osde_sucursales habilitadas, join con sucursales
    // activas. Una sede presencial sin dirección no se publica.
    const { data: osdeSucursales } = await supabase
      .from('osde_sucursales')
      .select('sucursal_id, telefono, email, codigo_postal, ciudad')
      .eq('profesional_id', profesionalId)
      .eq('habilitado', true)

    if (!osdeSucursales || osdeSucursales.length === 0) {
      return conNoStore(operationOutcome(404, 'not-found', MENSAJE_SIN_CONSULTORIOS))
    }

    const sucursalIds = osdeSucursales.map((s) => s.sucursal_id)
    const { data: sucursalesRows } = await supabase
      .from('sucursales')
      .select('id, nombre, direccion, es_online, orden')
      .in('id', sucursalIds)
      .eq('activo', true)
      .order('orden', { ascending: true })

    const porSucursalId = new Map(osdeSucursales.map((s) => [s.sucursal_id, s]))
    const sedes: SedeMerge[] = (sucursalesRows ?? [])
      .map((s) => {
        const osde = porSucursalId.get(s.id)
        return {
          id: s.id,
          nombre: s.nombre,
          direccion: s.direccion,
          es_online: s.es_online,
          telefono: osde?.telefono ?? null,
          email: osde?.email ?? null,
          codigo_postal: osde?.codigo_postal ?? null,
          ciudad: osde?.ciudad ?? null,
        }
      })
      // VR (online) detrás de osde_vr_habilitado — acordado con OSDE como
      // fuera de alcance por ahora. En false (default), solo se publican
      // sedes presenciales con dirección; en true, vuelve al criterio
      // original (online siempre entra, presencial solo con dirección).
      .filter((s) => (vrHabilitado ? (s.es_online || !!s.direccion) : (!s.es_online && !!s.direccion)))

    if (sedes.length === 0) {
      return conNoStore(operationOutcome(404, 'not-found', MENSAJE_SIN_CONSULTORIOS))
    }

    const { data: profesionalEspecialidades } = await supabase
      .from('osde_profesional_especialidades')
      .select('codigo_osde')
      .eq('profesional_id', profesionalId)

    if (!profesionalEspecialidades || profesionalEspecialidades.length === 0) {
      return conNoStore(operationOutcome(404, 'not-found', MENSAJE_SIN_CONSULTORIOS))
    }

    const { data: especialidades } = await supabase
      .from('osde_especialidades')
      .select('codigo_osde, nombre, snomed_code')
      .in('codigo_osde', profesionalEspecialidades.map((p) => p.codigo_osde))
      .eq('activo', true)

    if (!especialidades || especialidades.length === 0) {
      return conNoStore(operationOutcome(404, 'not-found', MENSAJE_SIN_CONSULTORIOS))
    }

    const apellidoNombre = `${profile.apellido}, ${profile.nombre}`

    const practitionerRole = {
      resourceType: 'PractitionerRole',
      practitioner: { reference: '#prestador', display: apellidoNombre },
      organization: { reference: '#empresa', display: providerCodigo },
      location: sedes.map((s) => ({
        reference: `#${s.id}`,
        display: s.es_online ? 'Videoconsulta (online)' : (s.direccion as string),
      })),
      // TODO(display SNOMED): osde_especialidades no tiene una columna de
      // "display" en inglés (el término estándar SNOMED, ej. "Nutritionist")
      // — nombre es el nombre interno en español ("NUTRICIÓN"). Hasta que
      // se agregue esa columna, coding.display y el texto siguen usando
      // nombre; el prefijo de text sí usa snomed_code cuando existe, como
      // pide el formato acordado.
      specialty: especialidades.map((e) => ({
        ...(e.snomed_code ? { coding: [{ system: 'http://snomed.info/sct', code: e.snomed_code, display: e.nombre }] } : {}),
        text: e.snomed_code ? `${e.snomed_code} - ${e.nombre}` : `${e.codigo_osde} - ${e.nombre}`,
      })),
      contained: [
        {
          resourceType: 'Practitioner',
          id: 'prestador',
          identifier: [{ system: 'http://www.afip.gob.ar/cuit', value: osdeProfesional.cuit }],
          name: [{ text: apellidoNombre, prefix: [osdeProfesional.prefijo] }],
        },
        {
          resourceType: 'Organization',
          id: 'empresa',
          identifier: [{ system: 'http://osde.com.ar/codigoproveedor', value: providerCodigo }],
        },
        ...sedes.map((s) => {
          const telecom = buildTelecom(s)
          return {
            resourceType: 'Location',
            id: s.id,
            status: 'active',
            type: [
              {
                coding: [
                  { system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode', code: 'PROFF', display: "Provider's Office" },
                ],
              },
            ],
            identifier: [{ system: 'http://osde.com.ar/consultorio', value: s.id }],
            ...(telecom ? { telecom } : {}),
            address: buildAddress(s, profile.provincia),
          }
        }),
      ],
    }

    return conNoStore(NextResponse.json(practitionerRole))
  } catch {
    console.error('[osde/consultorios/PractitionerRole] error inesperado')
    return conNoStore(osdeError(req, 500, 'Error interno'))
  }
}
