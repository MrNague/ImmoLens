import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import PhotoHero, { PhotoSection } from '../components/PhotoHero'
import LineChart from '../components/LineChart'
import Ticker from '../components/Ticker'
import ContourField from '../components/ContourField'
import { Gauge, Lollipops } from '../components/MiniCharts'
import { IconArrowRight } from '../components/Icons'
import { annualPrices, totalChange } from '../data/annual'
import { exampleInput } from '../data/history'
import type { HistoryEntry } from '../data/history'
import { PHOTOS } from '../data/photos'
import { DEFAULT_SCENARIO_YEAR, scenarioGrowth } from '../data/scenario'
import { useMarket } from '../data/source'
import { useEstimate } from '../data/useEstimate'
import { regionLabel, useI18n } from '../i18n/context'

interface OverviewProps {
  latest: HistoryEntry | undefined
  /** Opens the Schätzung with this living area. */
  onQuickEstimate: (area: number) => void
}

export default function Overview({ latest, onQuickEstimate }: OverviewProps) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const input = useMemo(() => latest?.input ?? exampleInput(market), [latest, market])
  const result = useEstimate(input)
  const benchmark = market.benchmark
  const annual = annualPrices(market)
  const first = annual[0]
  const last = annual[annual.length - 1]
  const change = totalChange(annual)
  const marketName = regionLabel(market.national.name, t)
  const price = latest?.price ?? result?.price ?? null
  const pctWhole = new Intl.NumberFormat(t.locale, { style: 'percent', maximumFractionDigits: 0 })

  // Price per m² by year, then the scenario of the estimate (growth applied to the last value).
  const scenario = result ? scenarioGrowth(result, last.year, DEFAULT_SCENARIO_YEAR) : []
  const chartPoints = [
    ...annual.map((p) => ({ value: p.pricePerM2 })),
    ...scenario.map((s) => ({ value: last.pricePerM2 * s.factor })),
  ]
  const lastScenario = scenario[scenario.length - 1]
  const xTicks = [
    { index: 0, label: String(first.year) },
    { index: annual.length - 1, label: String(last.year) },
    ...(lastScenario ? [{ index: chartPoints.length - 1, label: String(lastScenario.year) }] : []),
  ]
  const valuesText = annual.map((p) => `${p.year} ${f.euro(p.pricePerM2)}`).join(', ')
  const scenarioText = lastScenario ? `${lastScenario.year} ≈ ${f.euro(last.pricePerM2 * lastScenario.factor)}` : null

  // Gauge scale: 0–50 %, wider when the change is larger.
  const gaugeMax = change === null ? 0.5 : Math.max(0.5, Math.ceil(change * 4) / 4)

  return (
    <>
      <PhotoHero photo={PHOTOS.berlinAerial} size="home" shade={0.5}>
        <div className="home-hero a-up">
          <p className="pill-badge glass">
            <span className="pill-badge__label">{t.overview.badgeLabel}</span>
            {benchmark ? t.overview.badge(benchmark.anchorYear) : t.overview.badgeGeneric(market.source.name)}
          </p>
          <h1 className="display-title">{benchmark ? t.overview.title : t.overview.titleGeneric}</h1>
          <p className="hero-lead">{benchmark ? t.overview.lead(DEFAULT_SCENARIO_YEAR) : t.overview.leadGeneric(DEFAULT_SCENARIO_YEAR)}</p>
          <QuickForm initialArea={input.area} onSubmit={onQuickEstimate} />
        </div>

        <div className="pins" aria-hidden="true">
          <p className="pin pin--market glass a-pop">
            <span className="pulse-dot" />
            {t.overview.pinMarket(marketName, f.euro(last.pricePerM2))}
          </p>
          {latest && (
            <p className="pin pin--yours a-pop">
              <span className="pin__ring" />
              <span className="pin__line" />
              <span className="pin__label">{benchmark ? t.overview.pinYours(f.price(latest.price)) : t.overview.pinYoursGeneric(f.price(latest.price))}</span>
            </p>
          )}
          {last.change !== null && (
            <p className="pin pin--note glass a-pop">{t.overview.pinChange(last.year, f.percent(Math.abs(last.change)).replace(/^\+/, ''), last.change >= 0)}</p>
          )}
        </div>

        <div className="hero-cards">
          <section className="gcard glass a-up" aria-labelledby="price-title" style={{ animationDelay: '.3s' }}>
            <div className="gcard__head">
              <h2 id="price-title" className="gcard__title">
                {benchmark ? t.overview.priceTitle : t.overview.priceTitleGeneric}
              </h2>
              {lastScenario && <span className="gcard__meta">{t.overview.priceSpan(first.year, lastScenario.year)}</span>}
            </div>
            <p className="gcard__value">
              <span className="gcard__number">{f.euro(last.pricePerM2)}</span>
              {last.change !== null && (
                <span className={last.change >= 0 ? 'delta delta--up' : 'delta delta--down'}>
                  {last.change >= 0 ? '▲' : '▼'} {f.percent(last.change)}
                </span>
              )}
            </p>
            <LineChart
              ariaLabel={t.overview.priceAria(valuesText, scenarioText)}
              points={chartPoints}
              forecastFrom={annual.length}
              activeIndex={annual.length - 1}
              xTicks={xTicks}
              formatY={f.int}
              height={160}
            />
            {lastScenario && (
              <p className="legend">
                <span className="legend__dash" aria-hidden="true" />
                {t.scenarioLegend}
              </p>
            )}
          </section>

          {change !== null && (
            <section className="gcard glass a-up" aria-labelledby="since-title" style={{ animationDelay: '.45s' }}>
              <h2 id="since-title" className="gcard__title">
                {t.overview.since(first.year)}
              </h2>
              <p className="gcard__sub">{t.overview.sinceText}</p>
              <Gauge
                fraction={Math.max(0, change) / gaugeMax}
                label={f.percent(change)}
                min={pctWhole.format(0)}
                max={pctWhole.format(gaugeMax)}
                ariaLabel={t.overview.gaugeAria(f.percent(change), pctWhole.format(gaugeMax))}
              />
              <p className="gcard__sub">{t.overview.sinceFromTo(f.euro(first.pricePerM2), f.euro(last.pricePerM2))}</p>
            </section>
          )}

          <section className="gcard glass a-up" aria-labelledby="annual-title" style={{ animationDelay: '.6s' }}>
            <h2 id="annual-title" className="gcard__title">
              {t.overview.annual}
            </h2>
            <p className="gcard__sub">{t.overview.annualUnit(first.year, last.year)}</p>
            <Lollipops
              values={annual.map((p) => ({ label: String(p.year).slice(-2), value: p.pricePerM2 }))}
              ariaLabel={t.overview.annualAria(valuesText)}
            />
          </section>
        </div>
      </PhotoHero>

      <Ticker code={benchmark ? t.benchmark.ticker : marketName} points={annual} source={market.source.name} />

      <PhotoSection photo={PHOTOS.berlinFriedrichshain} shade={0.62} labelledBy="scope-title">
        <div className="split">
          <div className="split__text">
            <p className="eyebrow">{t.overview.scope.eyebrow}</p>
            <h2 id="scope-title" className="section-title">
              {benchmark ? t.overview.scope.title : t.overview.scope.titleGeneric(market.regions.length)}
            </h2>
            <p className="section-lead">
              {benchmark ? t.overview.scope.text : t.overview.scope.textGeneric(`${market.dataset.periodStart} – ${market.dataset.periodEnd}`)}
            </p>
          </div>
          <dl className="facts glass">
            {benchmark ? (
              <>
                <Fact label={t.overview.scope.area} value={t.benchmark.coverage} />
                <Fact label={t.overview.scope.type} value={t.benchmark.propertyKind} />
                <Fact label={t.overview.scope.measure} value={t.overview.scope.measureValue} />
              </>
            ) : (
              <>
                <Fact label={t.overview.scope.regions} value={f.int(market.regions.length)} />
                <Fact label={t.overview.scope.period} value={`${market.dataset.periodStart} – ${market.dataset.periodEnd}`} />
                <Fact label={t.overview.scope.size} value={f.int(market.dataset.size)} />
              </>
            )}
            <Fact label={t.overview.scope.license} value={market.source.license} />
            <div className="facts__wide">
              <dt>{t.overview.scope.source}</dt>
              <dd>{market.source.url ? <a href={market.source.url}>{market.source.name}</a> : market.source.name}</dd>
            </div>
          </dl>
        </div>
      </PhotoSection>

      <section className="section section--contour on-dark" aria-labelledby="flow-title">
        <ContourField />
        <div className="container section--contour__inner">
          <p className="eyebrow">{t.overview.flow.eyebrow}</p>
          <h2 id="flow-title" className="section-title">
            {benchmark ? t.overview.flow.title : t.overview.flow.titleGeneric}
          </h2>
          <p className="section-lead">{t.overview.flow.text}</p>
          <ol className="flow">
            {(benchmark
              ? t.overview.flow.steps({
                  from: first.year,
                  to: last.year,
                  anchor: f.euro(benchmark.anchorPricePerM2),
                  year: benchmark.anchorYear,
                  area: `${f.int(input.area)} m²`,
                  result: f.price(price ?? benchmark.anchorPricePerM2 * input.area),
                })
              : t.overview.flow.stepsGeneric({
                  size: f.int(market.dataset.size),
                  period: `${market.dataset.periodStart} – ${market.dataset.periodEnd}`,
                  synthetic: market.dataMode === 'synthetic',
                  result: price === null ? '–' : f.price(price),
                })
            ).map((step, i, steps) => (
              <li key={step.label} className={`flow__step${i === steps.length - 1 ? ' flow__step--result' : ''}`}>
                <p className="flow__label">
                  {String(i + 1).padStart(2, '0')} · {step.label}
                </p>
                <p className="flow__title">{step.title}</p>
                <p className="flow__text">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <PhotoSection photo={PHOTOS.berlinRummelsburg} shade={0.55} labelledBy="cta-title">
        <div className="cta glass">
          <h2 id="cta-title" className="section-title section-title--sm">
            {benchmark ? t.overview.cta.title : t.overview.cta.titleGeneric}
          </h2>
          <p className="section-lead">{benchmark ? t.overview.cta.text : t.overview.cta.textGeneric}</p>
          <a className="btn btn--primary btn--pill btn--lg" href="#/schaetzung">
            {benchmark ? t.overview.cta.button : t.overview.cta.buttonGeneric}
            <IconArrowRight size={18} />
          </a>
        </div>
      </PhotoSection>
    </>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

const MIN_AREA = 15
const MAX_AREA = 500

function QuickForm({ initialArea, onSubmit }: { initialArea: number; onSubmit: (area: number) => void }) {
  const { t, f } = useI18n()
  const [value, setValue] = useState(() => f.int(initialArea))
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    const area = Number(value.trim().replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(area) || area < MIN_AREA || area > MAX_AREA) {
      setInvalid(true)
      return
    }
    onSubmit(area)
  }

  return (
    <form className="quick glass" aria-label={t.overview.quickAria} onSubmit={submit} noValidate>
      <label htmlFor="hero-area" className="quick__label">
        {t.estimate.area}
      </label>
      <input
        id="hero-area"
        className="quick__input"
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setInvalid(false)
        }}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'hero-area-error' : undefined}
      />
      <span className="quick__unit" aria-hidden="true">
        m²
      </span>
      <button type="submit" className="btn btn--primary btn--pill">
        {t.overview.quickSubmit}
        <IconArrowRight size={16} />
      </button>
      {invalid && (
        <p id="hero-area-error" className="quick__error" role="alert">
          {t.estimate.areaHint}
        </p>
      )}
    </form>
  )
}
