import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import Hero from '../components/Hero'
import LineChart from '../components/LineChart'
import { IconArea, IconBars, IconBed, IconCalendar, IconDatabase, IconHome, IconLayers, IconPin } from '../components/Icons'
import { matchRegion, projectedFrom, regionalMedian, valueSeries } from '../data/market'
import { useMarket } from '../data/source'
import { createEntry, exampleInput } from '../data/history'
import type { HistoryEntry } from '../data/history'
import { regionLabel, useI18n } from '../i18n/context'

/** Latest saved estimate, or an example estimate when the history is empty. */
function useDisplayedEntry(latest: HistoryEntry | undefined): HistoryEntry | null {
  const { market, source } = useMarket()
  const [example, setExample] = useState<HistoryEntry | null>(null)
  useEffect(() => {
    if (latest) return
    let current = true
    const input = exampleInput(market)
    source.estimate(input, market).then(
      (result) => current && setExample(createEntry(input, result)),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [latest, market, source])
  return latest ?? example
}

export default function Overview({ latest }: { latest: HistoryEntry | undefined }) {
  const entry = useDisplayedEntry(latest)
  return entry ? <OverviewContent entry={entry} isExample={!latest} /> : null
}

function OverviewContent({ entry, isExample }: { entry: HistoryEntry; isExample: boolean }) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const valuationDate = new Date(entry.createdAt)
  const { region: marketRegion } = matchRegion(market, entry.input.address)
  const medianValue = regionalMedian(market, marketRegion, entry.input, valuationDate)
  const delta = entry.price / medianValue - 1
  const benchmark = market.benchmark
  const metrics = market.metrics
  const region = regionLabel(entry.regionName, t)

  const series = valueSeries(market, marketRegion, entry.price, valuationDate)
  const xTicks = series
    .map((p, index) => ({ index, date: p.date }))
    .filter(({ date }) => date.getMonth() === 0)
    .map(({ index, date }) => ({ index, label: String(date.getFullYear()) }))

  const features = [
    { icon: <IconArea size={20} />, label: t.livingArea, value: `${f.int(entry.input.area)} m²` },
    ...(!benchmark ? [
      { icon: <IconBed size={20} />, label: t.rooms, value: f.int(entry.input.rooms) },
      { icon: <IconCalendar size={20} />, label: t.yearBuilt, value: String(entry.input.yearBuilt) },
    ] : []),
    { icon: <IconPin size={20} />, label: t.location, value: region },
  ]

  return (
    <>
      <Hero
        accentBar
        title={t.overview.title}
        subtitle={
          <>
            {t.overview.subtitle1}
            <br className="br-desktop" /> {t.overview.subtitle2}
          </>
        }
      />

      <div className="container page">
        <div className="overview-top">
          <section className="card card--tint current-estimate" aria-labelledby="current-title">
            <IconHome size={36} className="current-estimate__icon" />
            <div>
              <h2 id="current-title" className="card__title">
                {benchmark ? t.benchmark.title : isExample ? t.overview.example : t.overview.current}
              </h2>
              <p className="current-estimate__value">{f.price(entry.price)}</p>
              {benchmark ? <p>{t.benchmark.explanation}</p> : (
              <p className="current-estimate__meta">
                <span className={`badge ${delta >= 0 ? 'badge--up' : 'badge--down'}`}>
                  {delta >= 0 ? '↑' : '↓'} {f.percent(delta)}
                </span>
                {t.overview.vsMedian}
              </p>
              )}
            </div>
          </section>

          <div className="mini-stats">
            {benchmark
              ? <MiniStat icon={<IconLayers />} label={t.benchmark.anchor} value={f.perM2(benchmark.anchorPricePerM2)} caption={String(benchmark.anchorYear)} />
              : <MiniStat icon={<IconLayers />} label={t.overview.comparables} value={f.price(medianValue)} caption={t.overview.regionalMedian} />}
            {metrics && <MiniStat icon={<IconBars />} label={t.overview.modelQuality} value={`R² = ${f.r2(metrics.r2)}`} caption={market.dataMode === 'public' ? t.overview.testDataPublic : t.overview.testData} />}
            <MiniStat icon={<IconDatabase />} label={t.overview.dataBasis} value={f.int(market.dataset.size)} caption={benchmark ? t.benchmark.quarters : t.overview.properties} />
          </div>
        </div>

        <div className="overview-bottom">
          <section className="card" aria-labelledby="trend-title">
            <h2 id="trend-title" className="card__title">
              {t.overview.priceTrend}
            </h2>
            <LineChart
              ariaLabel={t.overview.chartAria(region)}
              points={series}
              xTicks={xTicks}
              formatY={f.price}
              smooth
              forecastFrom={projectedFrom(series)}
              activeIndex={series.length - 1}
              height={250}
            />
          </section>

          <section className="card" aria-labelledby="features-title">
            <h2 id="features-title" className="card__title card__title--icon">
              <IconHome size={22} /> {t.overview.features}
            </h2>
            <dl className="feature-list">
              {features.map((item) => (
                <div className="feature-list__row" key={item.label}>
                  <dt>
                    <span className="feature-list__icon">{item.icon}</span>
                    {item.label}
                  </dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </>
  )
}

function MiniStat({ icon, label, value, caption }: { icon: ReactNode; label: string; value: string; caption: string }) {
  return (
    <div className="card mini-stat">
      <span className="mini-stat__icon">{icon}</span>
      <div className="mini-stat__body">
        <p className="mini-stat__label">{label}</p>
        <p className="mini-stat__value">{value}</p>
        <p className="mini-stat__caption">{caption}</p>
      </div>
    </div>
  )
}
