import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getEffectiveTerapeutaIdServer } from '@/lib/auth/getEffectiveTerapeutaId'
import { tieneAccesoModulo } from '@/lib/modulos'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const supabase = createClient()
  // getEffectiveTerapeutaIdServer en vez de supabase.auth.getUser(): para un
  // profesional sin colaboradora, terapeutaId === su propio user.id (mismo
  // comportamiento de siempre). Para una colaboradora, resuelve el plan del
  // profesional principal, nunca el propio — el gate de abajo tiene que
  // mirar el plan de quien es dueño de la cuenta, no de quien está tipeando.
  const efectivo = await getEffectiveTerapeutaIdServer(supabase)
  if (!efectivo) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  if (!(await tieneAccesoModulo(supabase, 'nota_voz', efectivo.terapeutaId))) {
    return NextResponse.json({ error: 'plan_no_incluye_modulo', modulo: 'nota_voz' }, { status: 403 })
  }

  const formData = await request.formData()
  const audio = formData.get('audio') as Blob | null

  if (!audio) {
    return NextResponse.json({ error: 'No audio provided' }, { status: 400 })
  }

  const orchardForm = new FormData()
  orchardForm.append('file', audio, 'nota.webm')
  orchardForm.append('language', 'es')
  orchardForm.append('response_format', 'json')

  const response = await fetch('https://api.orchardrun.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.ORCHARD_API_KEY}`,
    },
    body: orchardForm,
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    console.error('[transcribir] Orchard error:', response.status, text)
    return NextResponse.json({ error: 'Transcription failed' }, { status: 500 })
  }

  const data = await response.json() as { text?: string }
  return NextResponse.json({ text: data.text ?? '' })
}
