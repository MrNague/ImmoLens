import Hero from './Hero'
import { IconInfo } from './Icons'
import { useI18n } from '../i18n/context'
import type { DataErrorCode, DataSourceKind } from '../data/contract'

interface DataStatusProps {
  state: 'loading' | { error: DataErrorCode }
  sourceKind: DataSourceKind
  onRetry: () => void
}

/** Shown instead of the pages while the market snapshot loads or failed to load. */
export default function DataStatus({ state, sourceKind, onRetry }: DataStatusProps) {
  const { t } = useI18n()

  return (
    <>
      <Hero title={t.data.title} subtitle={sourceKind === 'api' ? t.data.sourceApi : t.data.sourceSynthetic} />
      <div className="container page">
        {state === 'loading' ? (
          <section className="card data-status" role="status" aria-live="polite">
            <span className="data-status__spinner" aria-hidden="true" />
            <p>{t.data.loading}</p>
          </section>
        ) : (
          <section className="card notice data-status--error" role="alert">
            <IconInfo size={24} />
            <div>
              <h2>{t.data.errorTitle}</h2>
              <p>{t.data.errors[state.error]}</p>
              {sourceKind === 'api' && <p className="data-status__hint">{t.data.apiHint}</p>}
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
