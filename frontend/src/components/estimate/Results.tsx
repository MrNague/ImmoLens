import type { EstimateResult, MarketSnapshot, PropertyInput } from '../../data/contract'
import { forecastAt } from '../../data/market'
import type { Forecast } from '../../data/market'
import { targetDate } from '../../data/scenario'
import { useI18n } from '../../i18n/context'
import { IconInfo } from '../Icons'
import LineChart from '../LineChart'
import Calculation from './Calculation'
import ScenarioTable from './ScenarioTable'

interface ForecastChart {
  points: { date: Date; value: number }[]
  band: ({ low: number; high: number } | null)[]
  forecastFrom: number
  /** Index of the last known value (end of the data or the observed index). */
  knownIndex: number
  xTicks: { index: number; label: string }[]
}

/** Up to seven years of history, then the scenario up to `until`, with its range. */
function forecastChart(fc: Forecast, until: Date): ForecastChart {
  const history = fc.history.slice(-85)
  const target = forecastAt(fc, until)
  const ahead = fc.points.slice(0, fc.points.indexOf(target) + 1)
  const points = [...history, ...ahead]
  const firstProjected = ahead.findIndex((p) => p.projected)
  const tickMonth = fc.start.getMonth()
  return {
    points,
    band: [
      ...history.map((_, i) => (i === history.length - 1 && fc.startLow !== null && fc.startHigh !== null ? { low: fc.startLow, high: fc.startHigh } : null)),
      ...ahead.map(({ low, high }) => (low !== null && high !== null ? { low, high } : null)),
    ],
    // Data and observed index are drawn solid; the scenario from its first point on, dashed.
    forecastFrom: history.length + (firstProjected < 0 ? ahead.length : firstProjected),
    knownIndex: history.length - 1 + (firstProjected < 0 ? ahead.length : firstProjected),
    xTicks: points
      .map((p, index) => ({ index, date: p.date }))
      .filter(({ date }) => date.getMonth() === tickMonth)
      .map(({ index, date }) => ({ index, label: String(date.getFullYear()) })),
  }
}

function usePlainPercent() {
  const { t } = useI18n()
  const fmt = new Intl.NumberFormat(t.locale, { style: 'percent', maximumFractionDigits: 1 })
  return (v: number) => fmt.format(v)
}

/** Result card with the chart, then the calculation and the scenario table. */
export default function Results({ result, input, market, targetYear }: { result: EstimateResult; input: PropertyInput; market: MarketSnapshot; targetYear: number }) {
  const { t, f } = useI18n()
  const pct = usePlainPercent()
  const benchmark = market.benchmark
  const fc = result.forecast
  const target = forecastAt(fc, targetDate(targetYear))
  const chart = forecastChart(fc, targetDate(targetYear))
  const known = chart.points[chart.knownIndex]
  const area = `${f.int(input.area)} m²`
  const range = result.low === null || result.high === null ? null : `${f.price(result.low)} – ${f.price(result.high)}`
  const inflation = result.inflation
  const factorFormat = new Intl.NumberFormat(t.locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })

  return (
    <>
      <section className="result-card on-dark a-up" aria-labelledby="result-title" style={{ animationDelay: '.15s' }}>
        <div className="result-card__head">
          <h2 id="result-title" className="result-card__title">
            <span className="tag">{t.estimate.tag}</span>
            {t.estimate.resultMeta(area, benchmark.anchorYear)}
          </h2>
          <span className="result-card__date">{t.estimate.computedOn(f.dateLong(new Date(result.valuationDate)))}</span>
        </div>
        <p className="result-card__value">≈ {f.price(result.price)}</p>
        <p className="result-card__calc">
          {result.projection
            ? t.estimate.calcLineProjected(f.euro(result.region.pricePerM2), area, factorFormat.format(result.projection.factor), f.euro(result.price))
            : t.estimate.calcLine(f.euro(result.region.pricePerM2), area, f.euro(result.price))}
        </p>
        {result.projection && (
          <p className="result-card__note">{t.estimate.projectedNote(benchmark.anchorYear, f.monthYear(result.projection.from))}</p>
        )}

        {range ? (
          <p className="result-card__range">
            {t.estimate.rangeLabel}: <strong>{range}</strong>
          </p>
        ) : (
          <p className="notice-inline">
            <IconInfo size={18} />
            <span>
              <strong>{t.estimate.noRange}</strong> {t.estimate.noRangeBenchmark}
            </span>
          </p>
        )}

        <LineChart
          ariaLabel={t.estimate.chartAria({
            area,
            first: `${chart.points[0].date.getFullYear()} ≈ ${f.price(chart.points[0].value)}`,
            last: `${known.date.getFullYear()} ≈ ${f.price(known.value)}`,
            year: targetYear,
            target: f.price(target.value),
          })}
          points={chart.points}
          band={chart.band}
          forecastFrom={chart.forecastFrom}
          activeIndex={chart.knownIndex}
          marker={{ index: chart.knownIndex, label: t.estimate.lastReport }}
          endLabel={`${targetYear} ≈ ${f.price(target.value)}`}
          valueTag={f.int(known.value)}
          xTicks={chart.xTicks}
          formatY={f.int}
          smooth
          height={250}
        />

        <dl className="result-card__stats">
          <div>
            <dt>{t.estimate.scenarioAt(targetYear)}</dt>
            <dd>≈ {f.price(target.value)}</dd>
          </div>
          {target.real && inflation && (
            <div>
              <dt>{t.estimate.inReferenceEuros(inflation.referenceYear)}</dt>
              <dd>≈ {f.price(target.real.price)}</dd>
            </div>
          )}
          {inflation ? (
            <div>
              <dt>{t.estimate.inflationAssumption}</dt>
              <dd>
                {pct(inflation.assumedRate)} {t.perYear}
              </dd>
            </div>
          ) : (
            market.priceIndex && (
              <div>
                <dt>{t.focus.forecast.longRun}</dt>
                <dd>
                  {f.percent(market.priceIndex.longRun.growth)} {t.perYear}
                </dd>
              </div>
            )
          )}
        </dl>
        <p className="legend">
          <span className="legend__dash" aria-hidden="true" />
          {t.estimate.scenarioNote}
        </p>
      </section>

      <Calculation result={result} input={input} market={market} />

      <ScenarioTable result={result} fc={fc} />
    </>
  )
}
