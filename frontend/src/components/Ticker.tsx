import { useState } from 'react'
import type { AnnualPoint } from '../data/annual'
import { useI18n } from '../i18n/context'

interface TickerProps {
  code: string
  points: AnnualPoint[]
  source: string
}

/**
 * Scrolling band of annual prices. The row is rendered twice for a seamless loop;
 * the copy is hidden from screen readers. It can be paused (WCAG 2.2.2), pauses on
 * hover and focus, and does not move under prefers-reduced-motion.
 */
export default function Ticker({ code, points, source }: TickerProps) {
  const { t, f } = useI18n()
  const [paused, setPaused] = useState(false)
  const row = (hidden: boolean) => (
    <ul className="ticker__row" aria-hidden={hidden || undefined}>
      {points.map((p, i) => (
        <li key={p.year}>
          {i === 0 && <span className="ticker__code">{code}</span>}
          {p.year} {f.euro(p.pricePerM2)}
          {p.change !== null && (
            <span className={p.change >= 0 ? 'ticker__up' : 'ticker__down'}>
              {' '}
              {p.change >= 0 ? '▲' : '▼'} {f.percent(Math.abs(p.change)).replace(/^\+/, '')}
            </span>
          )}
        </li>
      ))}
      <li className="ticker__source">{t.overview.tickerSource(source)}</li>
    </ul>
  )
  return (
    <section className={`ticker${paused ? ' ticker--paused' : ''}`} aria-label={t.overview.tickerAria}>
      <div className="ticker__viewport">
        <div className="ticker__track">
          {row(false)}
          {row(true)}
        </div>
      </div>
      <button type="button" className="ticker__toggle" aria-pressed={paused} onClick={() => setPaused((v) => !v)}>
        <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>
        <span className="sr-only">{t.overview.tickerPause}</span>
      </button>
    </section>
  )
}
