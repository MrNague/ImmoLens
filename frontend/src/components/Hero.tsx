import type { ReactNode } from 'react'
import BuildingScene from './BuildingScene'

interface HeroProps {
  title: ReactNode
  subtitle: ReactNode
  /** Small blue bar above the title (Übersicht). */
  accentBar?: boolean
}

export default function Hero({ title, subtitle, accentBar }: HeroProps) {
  return (
    <section className="hero">
      <div className="hero-scene">
        <BuildingScene />
      </div>

      <div className="container hero__content">
        {accentBar && <span className="hero__bar" aria-hidden="true" />}
        <h1 className="hero__title">{title}</h1>
        <p className="hero__subtitle">{subtitle}</p>
      </div>

      <div className="hero__fade" aria-hidden="true" />
    </section>
  )
}
