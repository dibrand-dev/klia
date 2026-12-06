import Link from 'next/link'
import './not-found.css'

// Se renderiza cuando la página de la ficha llama a notFound() (paciente
// inexistente — ej. se unificó con otra ficha y ya no existe con ese id).
// Hereda el layout del dashboard (AppShell): mismo sidebar/nav que el resto
// de la app, a diferencia de los not-found del portal público (p/[...]/
// not-found.tsx), que son standalone y sin layout propio.
export default function FichaNoEncontrada() {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 md:px-7 pt-6 md:pt-8 pb-20">
      <div className="pnf-card" role="alert">
        <span className="pnf-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 4 8M8 12h3M3 3l18 18" />
          </svg>
        </span>
        <h1>No encontramos esta ficha</h1>
        <p>Puede que se haya unificado con otra o que ya no exista.</p>
        <Link href="/pacientes" className="btn primary">Volver a pacientes</Link>
      </div>
    </div>
  )
}
