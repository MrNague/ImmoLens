import { useEffect, useState } from 'react'
import PhotoHero from './PhotoHero'
import { IconInfo } from './Icons'
import { PHOTOS } from '../data/photos'
import { useI18n } from '../i18n/context'
import type { DataErrorCode, DataSourceKind } from '../data/contract'

interface DataStatusProps {
  state: 'loading' | { error: DataErrorCode }
  sourceKind: DataSourceKind
  onRetry: () => void
}

/** After this long, loading probably means a sleeping server is starting. */
const SLOW_MS = 5000

/** Shown instead of the pages while the market snapshot loads or failed to load. */
export default function DataStatus({ state, sourceKind, onRetry }: DataStatusProps) {
  const { t } = useI18n()
  const loading = state === 'loading'
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!loading) return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [loading])

  return (
    <>
      <PhotoHero photo={PHOTOS.berlinAerial} size="compact" shade={0.62}>
        <p className="eyebrow">{sourceKind === 'api' ? t.data.sourceApi : t.data.sourceSynthetic}</p>
        <h1 className="page-title">{t.data.title}</h1>
      </PhotoHero>
      <div className="container overlap">
        {state === 'loading' ? (
          <section className="panel status-card" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <div>
              <p>{t.data.loading}</p>
              {slow && sourceKind === 'api' && <p className="muted">{t.data.wakingUp}</p>}
            </div>
          </section>
        ) : (
          <section className="panel status-card status-card--error" role="alert">
            <IconInfo size={24} />
            <div>
              <h2 className="panel__title">{t.data.errorTitle}</h2>
              <p>{t.data.errors[state.error]}</p>
              {sourceKind === 'api' && <p className="muted">{t.data.apiHint}</p>}
              <button type="button" className="btn btn--primary" onClick={onRetry}>
                {t.data.retry}
              </button>
            </div>
          </section>
        )}
      </div>
    </>
  )
}
