import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import PhotoHero from '../components/PhotoHero'
import { ContourBackdrop } from '../components/ContourField'
import LineChart from '../components/LineChart'
import { IconArrowRight, IconChevronDown, IconInfo } from '../components/Icons'
import type { DataErrorCode, EstimateResult, MarketSnapshot, PropertyInput } from '../data/contract'
import { DataSourceError } from '../data/contract'
import { FORECAST_LAST_YEAR, forecast, forecastAt, longRun, valueSeries } from '../data/market'
import type { Forecast } from '../data/market'
import { PHOTOS } from '../data/photos'
import { DEFAULT_SCENARIO_YEAR } from '../data/scenario'
import { useMarket } from '../data/source'
import { useI18n } from '../i18n/context'

const CURRENT_YEAR = new Date().getFullYear()

/** Living area in m², or null when it is not a number between 15 and 500. */
function parseArea(value: string): number | null {
  const area = Number(value.trim().replace(',', '.'))
  return Number.isFinite(area) && area >= 15 && area <= 500 ? area : null
}

interface EstimateProps {
  initialInput: PropertyInput
  onEstimate: (input: PropertyInput, result: EstimateResult, targetYear: number) => void
}

export default function Estimate({ initialInput, onEstimate }: EstimateProps) {
  const { t } = useI18n()
  const { market, source } = useMarket()
  const benchmark = market.benchmark
  const [area, setArea] = useState(() => String(initialInput.area).replace('.', ','))
  const [targetYear, setTargetYear] = useState(DEFAULT_SCENARIO_YEAR)
  const yearOptions = Object.fromEntries(
    Array.from({ length: Math.max(1, FORECAST_LAST_YEAR - CURRENT_YEAR) }, (_, i) => {
      const year = String(CURRENT_YEAR + i + 1)
      return [year, year]
    }),
  )
  const [areaInvalid, setAreaInvalid] = useState(false)
  const [input, setInput] = useState<PropertyInput>(initialInput)
  const [result, setResult] = useState<EstimateResult | null>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<DataErrorCode | null>(null)
  const [saved, setSaved] = useState(false)

  // Value of the property the page opened with (not saved to the history).
  useEffect(() => {
    let current = true
    source.estimate(initialInput, market).then(
      (value) => current && setResult(value),
      (error: unknown) => current && setFailure(error instanceof DataSourceError ? error.code : 'network'),
    )
    return () => {
      current = false
    }
  }, [source, market, initialInput])

  function changeArea(value: string) {
    setArea(value)
    setAreaInvalid(false)
    setSaved(false)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsedArea = parseArea(area)
    setAreaInvalid(parsedArea === null)
    if (parsedArea === null) {
      document.getElementById('area')?.focus()
      return
    }
    if (pending) return
    // The API contract asks for more than the area; Berlin has one fixed value for the rest.
    const parsed: PropertyInput = { ...initialInput, ...market.fixedInputs, address: market.national.name, area: parsedArea }
    setPending(true)
    setFailure(null)
    try {
      const value = await source.estimate(parsed, market)
      setInput(parsed)
      setResult(value)
      onEstimate(parsed, value, targetYear)
      setSaved(true)
    } catch (error) {
      setFailure(error instanceof DataSourceError ? error.code : 'network')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <PhotoHero photo={PHOTOS.berlinAerial} size="compact" shade={0.58}>
        <p className="eyebrow">{t.estimate.eyebrow(benchmark.anchorYear)}</p>
        <h1 className="page-title">{t.estimate.title}</h1>
        <p className="hero-lead">{t.benchmark.calculation}</p>
      </PhotoHero>

      <ContourBackdrop>
        <div className="container overlap estimate-layout">
          <form className="panel form-card a-up" onSubmit={handleSubmit} noValidate aria-labelledby="form-title">
            <h2 id="form-title" className="panel__title">
              {t.estimate.formTitleBenchmark}
            </h2>

            <Field label={t.estimate.area} id="area" error={areaInvalid ? t.estimate.areaHint : undefined} hint={t.estimate.areaHint}>
              {(describedBy) => (
                <div className="input-unit">
                  <input
                    id="area"
                    className="input"
                    inputMode="decimal"
                    value={area}
                    onChange={(e) => changeArea(e.target.value)}
                    aria-invalid={areaInvalid}
                    aria-describedby={describedBy}
                  />
                  <span aria-hidden="true">m²</span>
                </div>
              )}
            </Field>

            <div className="field">
              <p className="field__label">{t.location}</p>
              <p className="field__static">{t.benchmark.coverage}</p>
              <p className="field__hint">{t.estimate.locationNote}</p>
            </div>

            <Field label={t.estimate.horizon} id="horizon">
              <Select id="horizon" value={String(targetYear)} onChange={(v) => setTargetYear(Number(v))} options={yearOptions} />
            </Field>

            <p className="form-note">{t.estimate.excluded}</p>

            <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={pending} aria-busy={pending}>
              {pending ? t.estimate.computing : t.estimate.submitBenchmark}
              {!pending && <IconArrowRight size={18} />}
            </button>
            <p className={`form-status${failure ? ' form-status--error' : ''}`} role="status">
              {failure ? t.data.errors[failure] : saved ? t.estimate.saved : ''}
            </p>
          </form>

          <div className="results" aria-live="polite">
            {result ? (
              <Results result={result} input={input} market={market} targetYear={targetYear} />
            ) : (
              <section className="result-card on-dark result-card--loading" role="status">
                {failure ? t.data.errors[failure] : t.estimate.computing}
              </section>
            )}
          </div>
        </div>
      </ContourBackdrop>
    </>
  )
}

/* ---------- results ---------- */

interface ForecastChart {
  points: { date: Date; value: number }[]
  band: ({ low: number; high: number } | null)[]
  forecastFrom: number
  /** Index of the last known value (end of the data or the observed index). */
  knownIndex: number
  xTicks: { index: number; label: string }[]
}

/** Up to seven years of history, then the scenario up to `until`, with its range. */
function forecastChart(market: MarketSnapshot, result: EstimateResult, fc: Forecast, until: Date): ForecastChart {
  const history = (fc.history ?? valueSeries(market, result.region, fc.startValue, fc.start)).slice(-85)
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

/** Same month as today in the target year. */
function targetDate(year: number): Date {
  return new Date(year, new Date().getMonth(), 1)
}

function usePlainPercent() {
  const { t } = useI18n()
  const fmt = new Intl.NumberFormat(t.locale, { style: 'percent', maximumFractionDigits: 1 })
  return (v: number) => fmt.format(v)
}

function Results({ result, input, market, targetYear }: { result: EstimateResult; input: PropertyInput; market: MarketSnapshot; targetYear: number }) {
  const { t, f } = useI18n()
  const pct = usePlainPercent()
  const benchmark = market.benchmark
  const fc = result.forecast ?? forecast(market, result)
  const target = forecastAt(fc, targetDate(targetYear))
  const chart = forecastChart(market, result, fc, targetDate(targetYear))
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
            <div>
              <dt>{t.focus.forecast.longRun}</dt>
              <dd>
                {f.percent(longRun(market).growth)} {t.perYear}
              </dd>
            </div>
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

function Calculation({ result, input, market }: { result: EstimateResult; input: PropertyInput; market: MarketSnapshot }) {
  const { t, f } = useI18n()
  const benchmark = market.benchmark
  const factor = new Intl.NumberFormat(t.locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  const factorRows = [
    ...(Math.abs(result.marketFactor - 1) > 0.0005 ? [{ key: 'market', label: t.estimate.marketRow, factor: result.marketFactor }] : []),
    ...(result.projection ? [{ key: 'projection', label: t.focus.projectionFactor(f.monthYear(result.projection.from)), factor: result.projection.factor }] : []),
  ]

  return (
    <section className="panel" aria-labelledby="calc-title">
      <h2 id="calc-title" className="panel__title">
        {t.estimate.calcTitle}
      </h2>
      <table className="calc-table">
        <thead>
          <tr>
            <th scope="col">{t.estimate.calcItem}</th>
            <th scope="col">{t.estimate.calcValue}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t.livingArea}</th>
            <td>{f.int(input.area)} m²</td>
          </tr>
          <tr>
            <th scope="row">{t.estimate.anchorRow(benchmark.anchorYear)}</th>
            <td>× {f.euro(result.region.pricePerM2)}</td>
          </tr>
          {factorRows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{`× ${factor.format(row.factor)}`}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t.estimate.resultRow}</th>
            <td>{f.euro(result.price)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="panel__note">
        {t.estimate.source}:{' '}
        <a href={benchmark.anchorSourceUrl}>
          {market.source.name}, {t.benchmark.anchorSource} {benchmark.anchorYear}
        </a>{' '}
        · {market.source.license}.{' '}
        {result.inflation && (
          <>
            {t.estimate.inflationSource}:{' '}
            <a href={result.inflation.sourceUrl}>{result.inflation.sourceName}</a>.
          </>
        )}
      </p>
    </section>
  )
}

/** Today, the next five years, then every five years up to FORECAST_LAST_YEAR. */
function milestoneYears(): number[] {
  const years = new Set<number>()
  for (let i = 1; i <= 5; i++) years.add(CURRENT_YEAR + i)
  for (let y = Math.ceil((CURRENT_YEAR + 6) / 5) * 5; y <= FORECAST_LAST_YEAR; y += 5) years.add(y)
  return [...years].filter((y) => y <= FORECAST_LAST_YEAR).sort((a, b) => a - b)
}

function ScenarioTable({ result, fc }: { result: EstimateResult; fc: Forecast }) {
  const { t, f } = useI18n()
  const hasRange = result.low !== null && result.high !== null
  const ref = result.inflation?.referenceYear
  const rows = [
    { key: 'today', label: t.focus.forecast.today, value: result.price, real: result.real?.price ?? null, low: result.low, high: result.high },
    ...milestoneYears().map((year) => {
      const p = forecastAt(fc, targetDate(year))
      return { key: String(year), label: String(year), value: p.value, real: p.real?.price ?? null, low: p.low, high: p.high }
    }),
  ]
  return (
    <details className="panel disclosure">
      <summary>
        <span className="panel__title">{t.estimate.scenarioTable}</span>
        <IconChevronDown size={20} className="disclosure__chevron" />
      </summary>
      <div className="table-scroll">
        <table className="data-table data-table--compact">
          <thead>
            <tr>
              <th scope="col">{t.focus.forecast.year}</th>
              <th scope="col" className="num">
                {t.focus.forecast.value}
              </th>
              {ref && (
                <th scope="col" className="num">
                  {t.focus.forecast.real(ref)}
                </th>
              )}
              {hasRange && (
                <th scope="col" className="num">
                  {t.focus.forecast.range}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td className="num">≈ {f.price(row.value)}</td>
                {ref && <td className="num">{row.real === null ? '–' : `≈ ${f.price(row.real)}`}</td>}
                {hasRange && <td className="num">{row.low !== null && row.high !== null ? `${f.price(row.low)} – ${f.price(row.high)}` : '–'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="panel__note">{t.focus.forecast.caveat}</p>
    </details>
  )
}

/* ---------- form parts ---------- */

function Field({
  label,
  id,
  error,
  hint,
  children,
}: {
  label: string
  id: string
  error?: string
  hint?: string
  /** A function receives the ids of the hint and error for aria-describedby. */
  children: ReactNode | ((describedBy: string | undefined) => ReactNode)
}) {
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      {typeof children === 'function' ? children(describedBy) : children}
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
    </div>
  )
}

function Select({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <div className="select">
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <IconChevronDown size={18} />
    </div>
  )
}
