'use client'

import { useRouter, useSearchParams } from 'next/navigation'

export default function SelectorMesFacturacion({
  opciones,
  valor,
}: {
  opciones: { valor: string; label: string }[]
  valor: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('mes', e.target.value)
    params.delete('pagina')
    router.push(`/ops/facturacion?${params.toString()}`)
  }

  return (
    <select
      value={valor}
      onChange={onChange}
      className="capitalize border border-outline-variant/30 rounded-xl px-3 py-2 text-sm font-medium text-on-surface bg-white"
    >
      {opciones.map((o) => (
        <option key={o.valor} value={o.valor} className="capitalize">
          {o.label}
        </option>
      ))}
    </select>
  )
}
