import { useMarket } from '../data/source'
import { useState } from 'react'
import Hero from '../components/Hero'
import LineChart from '../components/LineChart'
import { IconChevronRight, IconDoc, IconLayers, IconTrend } from '../components/Icons'
import type { PropertyInput } from '../data/contract'
import type { HistoryEntry } from '../data/history'
import { useI18n } from '../i18n/context'

interface HistoryProps {
  /** Oldest first. */
  entries: HistoryEntry[]
  onReuse: (input: PropertyInput) => void
}

export default function History({ entries, onReuse }: HistoryProps) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const hero = (
    <Hero
      title={t.history.title}
      subtitle={
        <>
          {t.history.subtitle1}
          <span className="hide-mobile">{t.history.subtitleMid}</span>
          {t.history.subtitle2}
        </>
      }
    />
  )

  if (entries.length === 0) {
    return (
      <>
        {hero}
        <div className="container page">
          <section className="card empty">
            <IconDoc size={36} />
            <h2 className="card__title">{t.history.emptyTitle}</h2>
            <p>{t.history.emptyText}</p>
            <a className="btn btn--primary" href="#/schaetzung">
              {t.history.toEstimate}
            </a>
          </section>
        </div>
      </>
    )
  }

  const first = entries[0]
  const last = entries[entries.length - 1]
  const change = last.price / first.price - 1
  const selectedIndex = Math.max(0, entries.findIndex((e) => e.id === selectedId))
  const activeIndex = selectedId === null ? entries.length - 1 : selectedIndex
  const active = entries[activeIndex]
  const newestFirst = [...entries].reverse()

  return (
    <>
      {hero}
      <div className="container page">
        <div className="history-stats">
          <div className="card card--tint hstat hstat--main">
            <IconLayers size={34} className="hstat__icon" />
            <div>
              <p className="hstat__label">{t.history.last}</p>
              <p className="hstat__value">≈ {f.price(last.price)}</p>
            </div>
          </div>
          <div className="card card--tint hstat">
            <IconTrend size={34} className="hstat__icon" />
            <div>
              <p className="hstat__label hide-mobile">{t.history.change}</p>
              <p className={`hstat__value ${change >= 0 ? 'text-up' : 'text-down'}`}>{f.percent(change)}</p>
              <p className="hstat__caption hide-mobile">{t.history.sinceFirst}</p>
            </div>
          </div>
          <div className="card card--tint hstat">
            <IconDoc size={34} className="hstat__icon" />
            <div>
              <p className="hstat__label hide-mobile">{t.history.count}</p>
              <p className="hstat__value">{entries.length}</p>
            </div>
          </div>
        </div>

        <div className="history-grid">
          <section className="card" aria-labelledby="value-title">
            <h2 id="value-title" className="card__title card__title--lg">
              {t.history.valueTrend}
            </h2>
            <LineChart
              ariaLabel={t.history.chartAria}
              points={entries.map((e) => ({ value: e.price }))}
              xTicks={entries.map((e, index) => ({ index, label: f.dateShort(new Date(e.createdAt)) }))}
              formatY={f.euro}
              dots
              activeIndex={activeIndex}
              height={280}
              tooltip={
                <>
                  <strong>≈ {f.price(active.price)}</strong>
                  <span>{f.dateLong(new Date(active.createdAt))}</span>
                </>
              }
            />
          </section>

          <section className="card" aria-labelledby="list-title">
            <h2 id="list-title" className="card__title card__title--lg">
              {t.history.previous}
            </h2>
            <ol className="timeline">
              {newestFirst.map((e) => {
                const isActive = e.id === active.id
                return (
                  <li key={e.id} className={`timeline__item${isActive ? ' timeline__item--active' : ''}`}>
                    <button type="button" className="timeline__btn" aria-pressed={isActive} onClick={() => setSelectedId(e.id)}>
                      <span className="timeline__date">{f.dateLong(new Date(e.createdAt))}</span>
                      <span className="timeline__value">≈ {f.price(e.price)}</span>
                      <IconChevronRight size={18} />
                    </button>
                  </li>
                )
              })}
            </ol>

            <div className="entry-detail">
              <p className="entry-detail__title">{active.input.address}</p>
              <p className="entry-detail__meta">
                {t.propertyTypes[active.input.type]} · {f.int(active.input.area)} m²
                {!market.benchmark && <> · {active.input.rooms} {t.rooms} · {t.yearBuilt} {active.input.yearBuilt} · {t.conditions[active.input.condition]}</>}
              </p>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onReuse(active.input)}>
                {t.history.reuse}
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
