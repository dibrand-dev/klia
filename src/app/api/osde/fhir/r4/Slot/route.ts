import { handleGetSlot } from '@/lib/osde/fhir-slot-handler'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export const GET = handleGetSlot
