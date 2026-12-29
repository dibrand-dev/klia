'use client'

import styles from './checkout.module.css'
import CheckoutBrick from './CheckoutBrick'
import { PlanIcon, IconCalendar, IconChevronDown, IconCard, IconLock } from './icons'

interface Props {
  plan: string
  planNombre: string
  monto: number
  modulosIncluidos: string[]
  payerEmail: string
  publicKey: string
}

function proximoCobroLabel(): string {
  const proximo = new Date()
  proximo.setMonth(proximo.getMonth() + 1)
  return proximo.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
}

export default function CheckoutResumen({ plan, planNombre, monto, modulosIncluidos, payerEmail, publicKey }: Props) {
  const esPrem = plan === 'premium'
  const montoFmt = `$${monto.toLocaleString('es-AR')}`
  const proximo = proximoCobroLabel()

  const queIncluye = (
    <ul className={styles.ml2}>
      {modulosIncluidos.map((nombre) => (
        <li key={nombre}>
          <IconCard size={15} />
          <span>{nombre}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <div className={styles.coWrap}>
      {/* Desktop: resumen amplio con "Qué incluye" embebido */}
      <section className={`${styles.sm} ${esPrem ? styles.prem : ''}`} aria-label="Resumen de tu suscripción">
        <div className={styles.smH}>
          <span className={styles.pi}>
            <PlanIcon slug={plan} />
          </span>
          <div>
            <p className={styles.k}>Plan mensual</p>
            <p className={styles.pn}>{planNombre}</p>
          </div>
          <p className={styles.tot}>
            <span className={styles.big}>{montoFmt}</span>
            <span className={styles.un}>/mes</span>
          </p>
        </div>

        <div className={styles.when}>
          <IconCalendar />
          <p>
            <b>Se cobra hoy.</b> Después, el mismo día de cada mes (próximo: {proximo}).
          </p>
        </div>

        <details className={styles.cmpInc}>
          <summary>
            Qué incluye
            <IconChevronDown />
          </summary>
          {queIncluye}
        </details>

        <p className={styles.dfoot}>
          <IconCard />
          Débito automático. Cancelás cuando quieras.
        </p>
      </section>

      {/* Mobile: resumen compacto de 2 líneas */}
      <section className={`${styles.smm} ${esPrem ? styles.prem : ''}`} aria-label="Resumen de tu suscripción">
        <p className={styles.l1}>
          <span className={styles.pi}>
            <PlanIcon slug={plan} size={15} />
          </span>
          <b>{planNombre}</b>
          <span className={styles.md}>· mensual</span>
          <span className={styles.pp}>
            <b>{montoFmt}</b>/mes
          </span>
        </p>
        <p className={styles.l2}>Se cobra hoy · próximo cobro {proximo}</p>
      </section>

      {/* Formulario — una sola instancia del Brick, reposicionada por CSS */}
      <section className={styles.pay} aria-labelledby="pay-t">
        <h2 id="pay-t">Datos de tu tarjeta</h2>
        <CheckoutBrick plan={plan} modalidad="mensual" monto={monto} payerEmail={payerEmail} publicKey={publicKey} />
        <p className={styles.mpn}>
          <IconLock />
          Pago procesado por Mercado Pago. Klia no guarda los datos de tu tarjeta.
        </p>
      </section>

      {/* Mobile: "Qué incluye" debajo del formulario */}
      <details className={`${styles.cmpInc} ${styles.cmpIncMobile}`}>
        <summary>
          Qué incluye
          <IconChevronDown />
        </summary>
        {queIncluye}
      </details>
    </div>
  )
}
