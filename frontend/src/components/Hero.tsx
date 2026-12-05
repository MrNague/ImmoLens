import type { ReactNode } from 'react'

interface HeroProps {
  title: ReactNode
  subtitle: ReactNode
}

/** Page title band under the header. */
export default function Hero({ title, subtitle }: HeroProps) {
  return (
    <section className="hero">
      <div className="container hero__content">
        <h1 className="hero__title">{title}</h1>
        <p className="hero__subtitle">{subtitle}</p>
      </div>
    </section>
  )
}
