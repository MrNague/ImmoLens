import Hero from '../components/Hero'
import { IconArrowRight, IconBars, IconCheck, IconCog, IconDatabase, IconInfo } from '../components/Icons'
import { useMarket } from '../data/source'
import { useI18n } from '../i18n/context'

const STEP_ICONS = [IconDatabase, IconCog, IconBars]

export default function Method() {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const metrics = market.metrics
  if (market.benchmark) {
    const benchmark = market.benchmark
    return (
      <>
        <Hero title={t.method.title} subtitle={t.benchmark.title} />
        <div className="container page">
          <section className="card">
            <h2 className="card__title">{t.benchmark.calculation}</h2>
            <p>{t.benchmark.explanation}</p>
            <p>{t.benchmark.anchor} ({benchmark.anchorYear}) · {f.perM2(benchmark.anchorPricePerM2)}</p>
            <p>{t.benchmark.forecast}</p>
            <ul>
              <li><a href={benchmark.anchorSourceUrl}>{t.benchmark.anchorSource}</a></li>
              {market.source.url && <li><a href={market.source.url}>{market.source.name}</a></li>}
            </ul>
          </section>
        </div>
      </>
    )
  }
  if (!metrics) return null
  const isPublic = market.dataMode === 'public'
  const total = f.int(market.dataset.size)
  const period = `${market.dataset.periodStart} – ${market.dataset.periodEnd}`
  const dataItems = isPublic
    ? t.method.dataItemsPublic(total, market.regions.length, period, market.source.name)
    : t.method.dataItems(total, market.regions.length)

  return (
    <>
      <Hero
        title={t.method.title}
        subtitle={
          <>
            {t.method.subtitle1}
            <br className="br-desktop" /> {t.method.subtitle2}
          </>
        }
      />

      <div className="container page">
        <section className="card pipeline" aria-label={t.method.flowAria}>
          {t.method.steps.map((s, i) => {
            const StepIcon = STEP_ICONS[i]
            return (
              <div className="pipeline__step-wrap" key={s.title}>
                <div className="pipeline__step">
                  <span className="pipeline__icon">
                    <StepIcon size={30} />
                  </span>
                  <div>
                    <p className="pipeline__title">{s.title}</p>
                    <p className="pipeline__text">{s.text}</p>
                  </div>
                </div>
                {i < t.method.steps.length - 1 && <IconArrowRight size={22} className="pipeline__arrow" />}
              </div>
            )
          })}
        </section>

        <div className="method-grid">
          <section className="card" aria-labelledby="data-title">
            <h2 id="data-title" className="card__title card__title--lg">
              {t.method.dataTitle}
            </h2>
            <ul className="checklist">
              {dataItems.map((item) => (
                <li key={item}>
                  <IconCheck size={18} />
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section className="card" aria-labelledby="model-title">
            <h2 id="model-title" className="card__title card__title--lg">
              {t.method.modelTitle}
            </h2>
            <div className="model-info">
              <IconCog size={26} />
              <div>
                <p className="model-info__title">{t.method.algorithm}</p>
                <p className="model-info__text">{isPublic ? t.method.algorithmTextPublic : t.method.algorithmText}</p>
              </div>
            </div>
            <div className="model-info">
              <IconBars size={26} />
              <div>
                <p className="model-info__title">{t.method.metrics}</p>
                <p className="model-info__text">{metrics.split === 'chronological'
                    ? t.method.testSplitChrono(f.int(metrics.testSize), total)
                    : t.method.testSplit(f.int(metrics.testSize), total)}</p>
              </div>
            </div>
            <dl className="metrics-table">
              <div>
                <dt>R²</dt>
                <dd>{f.r2(metrics.r2)}</dd>
              </div>
              <div>
                <dt>MAE</dt>
                <dd>≈ {f.euro(metrics.mae)}</dd>
              </div>
              <div>
                <dt>RMSE</dt>
                <dd>≈ {f.euro(metrics.rmse)}</dd>
              </div>
            </dl>
          </section>
        </div>

        <section className="card notice" aria-labelledby="notice-title">
          <IconInfo size={24} />
          <div>
            <h2 id="notice-title">{t.method.noticeTitle}</h2>
            <p>{isPublic ? t.method.noticeTextPublic(market.source.name, market.source.license) : t.method.noticeText}</p>
          </div>
        </section>
      </div>
    </>
  )
}
