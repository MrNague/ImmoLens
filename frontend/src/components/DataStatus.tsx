import { useEffect, useState } from 'react'
import Hero from './Hero'
import { IconInfo } from './Icons'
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
      <Hero title={t.data.title} subtitle={sourceKind === 'api' ? t.data.sourceApi : t.data.sourceSynthetic} />
      <div className="container page">
        {state === 'loading' ? (
          <section className="card data-status" role="status" aria-live="polite">
            <span className="data-status__spinner" aria-hidden="true" />
            <p>{t.data.loading}</p>
            {slow && sourceKind === 'api' && <p className="data-status__hint">{t.data.wakingUp}</p>}
          </section>
        ) : (
          <section className="card notice data-status--error" role="alert">
            <IconInfo size={24} />
            <div>
              <h2>{t.data.errorTitle}</h2>
              <p>{t.data.errors[state.error]}</p>
              {/* Developer hint only; visitors get the error text and the retry button. */}
              {import.meta.env.DEV && sourceKind === 'api' && <p className="data-status__hint">{t.data.apiHint}</p>}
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
