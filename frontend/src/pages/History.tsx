import { useEffect, useRef, useState } from 'react'
import PhotoHero from '../components/PhotoHero'
import { ContourBackdrop } from '../components/ContourField'
import { IconArrowRight } from '../components/Icons'
import type { PropertyInput } from '../data/contract'
import type { HistoryEntry } from '../data/history'
import { PHOTOS } from '../data/photos'
import { useMarket } from '../data/source'
import { regionLabel, useI18n } from '../i18n/context'

interface HistoryProps {
  /** Oldest first. */
  entries: HistoryEntry[]
  onReuse: (input: PropertyInput) => void
  onClear: () => void
}

export default function History({ entries, onReuse, onClear }: HistoryProps) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const benchmark = market.benchmark
  const newestFirst = [...entries].reverse()
  const last = newestFirst[0]
  const first = entries[0]

  return (
    <>
      <PhotoHero photo={PHOTOS.frankfurtSkyline} size="page" shade={0.55}>
        <div className="page-hero a-up">
          <div>
            <p className="pill-badge glass">
              <span className="pill-badge__label">{t.history.badgeLabel}</span>
              {t.history.badge}
            </p>
            <h1 className="display-title">{t.history.title}</h1>
            <p className="hero-lead">{benchmark ? t.history.lead : t.history.leadGeneric}</p>
          </div>
          <a className="btn btn--primary btn--pill btn--lg" href="#/schaetzung">
            {benchmark ? t.history.newValue : t.history.newValueGeneric}
            <IconArrowRight size={18} />
          </a>
        </div>
        {last && (
          <dl className="stat-row a-up" style={{ animationDelay: '.3s' }}>
            <div className="stat glass">
              <dt>{t.history.last}</dt>
              <dd className="stat__value">{f.euro(last.price)}</dd>
              <dd className="stat__note">
                {f.dateLong(new Date(last.createdAt))} · {f.int(last.input.area)} m²
              </dd>
            </div>
            <div className="stat glass">
              <dt>{t.history.count}</dt>
              <dd className="stat__value">{f.int(entries.length)}</dd>
              <dd className="stat__note">{t.history.since(f.dateLong(new Date(first.createdAt)))}</dd>
            </div>
            <div className="stat glass">
              <dt>{t.history.dataState}</dt>
              <dd className="stat__value">{benchmark ? t.history.dataStateValue(benchmark.anchorYear) : market.dataset.periodEnd}</dd>
              <dd className="stat__note">{market.source.name}</dd>
            </div>
          </dl>
        )}
      </PhotoHero>

      <ContourBackdrop>
        <div className="container section section--tight">
          {entries.length === 0 ? (
            <section className="empty-state" aria-labelledby="empty-title">
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 19 20 7l14 12v15H6z" />
                <path d="M15 34V24h10v10" />
              </svg>
              <h2 id="empty-title" className="panel__title">
                {t.history.emptyTitle}
              </h2>
              <p>{t.history.emptyText}</p>
              <a className="btn btn--primary" href="#/schaetzung">
                {t.history.toEstimate}
              </a>
            </section>
          ) : (
            <>
              <div className="panel panel--flush table-scroll">
                <table className="data-table">
                  <caption>{t.history.caption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.history.colDate}</th>
                      <th scope="col" className="num">
                        {t.history.colArea}
                      </th>
                      <th scope="col" className="num">
                        {t.history.colValue}
                      </th>
                      <th scope="col" className="num">
                        {t.history.colPerM2}
                      </th>
                      {!benchmark && <th scope="col">{t.history.colRegion}</th>}
                      <th scope="col">{t.history.colHorizon}</th>
                      <th scope="col" className="num">
                        <span className="sr-only">{t.history.colAction}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {newestFirst.map((entry) => {
                      const date = f.dateLong(new Date(entry.createdAt))
                      const older = entry.modelId !== undefined && entry.modelId !== market.modelId
                      return (
                        <tr key={entry.id}>
                          <th scope="row">
                            {date}
                            {older && <span className="badge">{t.history.older}</span>}
                          </th>
                          <td className="num">{f.int(entry.input.area)} m²</td>
                          <td className="num strong">{f.euro(entry.price)}</td>
                          <td className="num muted">{f.euro(entry.pricePerM2)}</td>
                          {!benchmark && <td className="muted">{regionLabel(entry.regionName, t)}</td>}
                          <td className="muted">{entry.targetYear ?? '–'}</td>
                          <td className="num">
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onReuse(entry.input)} aria-label={t.history.reuseAria(date)}>
                              {t.history.reuse}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="history-foot">
                <p className="muted">{t.history.olderNote}</p>
                <ClearButton onClear={onClear} />
              </div>
            </>
          )}
        </div>
      </ContourBackdrop>
    </>
  )
}

/** Two-step delete, so one stray click cannot wipe the history. */
function ClearButton({ onClear }: { onClear: () => void }) {
  const { t } = useI18n()
  const [confirming, setConfirming] = useState(false)
  const yesRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)

  useEffect(() => {
    if (confirming) yesRef.current?.focus()
    else if (wasConfirming.current) triggerRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  if (!confirming) {
    return (
      <button ref={triggerRef} type="button" className="link-btn" onClick={() => setConfirming(true)}>
        {t.history.clear}
      </button>
    )
  }
  return (
    <div className="confirm" role="group" aria-label={t.history.clearConfirm}>
      <span>{t.history.clearConfirm}</span>
      <button ref={yesRef} type="button" className="btn btn--danger btn--sm" onClick={onClear}>
        {t.history.clearYes}
      </button>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirming(false)}>
        {t.history.clearNo}
      </button>
    </div>
  )
}
