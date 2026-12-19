import { useEffect, useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import PhotoHero from '../components/PhotoHero'
import { ContourBackdrop } from '../components/ContourField'
import LineChart from '../components/LineChart'
import { IconArrowRight, IconChevronDown, IconInfo } from '../components/Icons'
import type { Condition, DataErrorCode, EstimateResult, FixedField, FixedInputs, MarketSnapshot, PropertyInput, PropertyType } from '../data/contract'
import { DataSourceError } from '../data/contract'
import {
  FORECAST_LAST_YEAR,
  forecast,
  forecastAt,
  knownEnd,
  longRun,
  marketTrend,
  matchRegion,
  periodEnd,
  regionGroups,
  regionalGrowth,
  valueSeries,
} from '../data/market'
import type { Forecast } from '../data/market'
import { exampleInput } from '../data/history'
import { PHOTOS } from '../data/photos'
import { DEFAULT_SCENARIO_YEAR } from '../data/scenario'
import { useMarket } from '../data/source'
import { regionLabel, useI18n } from '../i18n/context'
import type { Dict } from '../i18n/translations'

interface FormState {
  address: string
  type: PropertyType
  area: string
  rooms: string
  yearBuilt: string
  condition: Condition
  floor: string
  balcony: boolean
  garden: boolean
  stationKm: string
}

type ErrorField = 'address' | 'area' | 'rooms' | 'yearBuilt' | 'floor' | 'stationKm'
type Errors = Partial<Record<ErrorField, true>>

const CURRENT_YEAR = new Date().getFullYear()

/** Name of the listed region an address belongs to (trained markets pick from a list). */
function regionName(market: MarketSnapshot, address: string): string {
  const match = matchRegion(market, address)
  return match.matched ? match.region.name : exampleInput(market).address
}

function errorText(field: ErrorField, t: Dict): string {
  switch (field) {
    case 'address':
      return t.estimate.addressError
    case 'area':
      return t.estimate.areaHint
    case 'rooms':
      return t.estimate.roomsRange
    case 'yearBuilt':
      return `1850 – ${CURRENT_YEAR}`
    case 'floor':
      return '0 – 30'
    case 'stationKm':
      return '0 – 50 km'
  }
}

/** The input with the market's fixed values filled in (the model ignores the rest). */
function withFixed(input: PropertyInput, fixed: FixedInputs): PropertyInput {
  return { ...input, ...fixed }
}

/** Fixed fields the note names; floor only matters when flats are possible. */
function hiddenFields(fixed: FixedInputs): FixedField[] {
  const order: FixedField[] = ['condition', 'floor', 'balcony', 'garden', 'stationKm']
  return order.filter((key) => fixed[key] !== undefined && !(key === 'floor' && fixed.type === 'haus'))
}

function toForm(input: PropertyInput): FormState {
  return {
    ...input,
    area: String(input.area).replace('.', ','),
    rooms: String(input.rooms),
    yearBuilt: String(input.yearBuilt),
    floor: String(input.floor),
    stationKm: String(input.stationKm).replace('.', ','),
  }
}

function parseNumber(value: string): number {
  return Number(value.trim().replace(',', '.'))
}

function validate(form: FormState): { input?: PropertyInput; errors: Errors } {
  const errors: Errors = {}
  const area = parseNumber(form.area)
  const rooms = parseNumber(form.rooms)
  const yearBuilt = parseNumber(form.yearBuilt)
  const floor = form.type === 'haus' ? 0 : parseNumber(form.floor)
  const stationKm = form.stationKm.trim() === '' ? 1 : parseNumber(form.stationKm)

  if (form.address.trim().length < 3) errors.address = true
  if (!Number.isFinite(area) || area < 15 || area > 500) errors.area = true
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > 12) errors.rooms = true
  if (!Number.isInteger(yearBuilt) || yearBuilt < 1850 || yearBuilt > CURRENT_YEAR) errors.yearBuilt = true
  if (!Number.isInteger(floor) || floor < 0 || floor > 30) errors.floor = true
  if (!Number.isFinite(stationKm) || stationKm < 0 || stationKm > 50) errors.stationKm = true

  if (Object.keys(errors).length > 0) return { errors }
  return {
    errors,
    input: {
      address: form.address.trim(),
      type: form.type,
      area,
      rooms,
      yearBuilt,
      condition: form.condition,
      floor,
      balcony: form.balcony,
      garden: form.garden,
      stationKm,
    },
  }
}

interface EstimateProps {
  initialInput: PropertyInput
  onEstimate: (input: PropertyInput, result: EstimateResult, targetYear: number) => void
}

export default function Estimate({ initialInput, onEstimate }: EstimateProps) {
  const { t } = useI18n()
  const { market, source } = useMarket()
  const pickList = market.dataMode !== 'synthetic' && market.regions.length > 0
  const benchmark = market.benchmark
  const fixed = market.fixedInputs ?? {}
  const shows = (key: keyof FixedInputs) => !benchmark && fixed[key] === undefined
  const showFloor = shows('floor') && shows('type')
  const fixedNote = benchmark ? null : t.estimate.fixedNote(fixed.type ?? null, hiddenFields(fixed))
  const [form, setForm] = useState<FormState>(() => {
    const state = toForm(withFixed(initialInput, fixed))
    return pickList ? { ...state, address: regionName(market, state.address) } : state
  })
  const [targetYear, setTargetYear] = useState(DEFAULT_SCENARIO_YEAR)
  const yearOptions = Object.fromEntries(
    Array.from({ length: Math.max(1, FORECAST_LAST_YEAR - CURRENT_YEAR) }, (_, i) => {
      const year = String(CURRENT_YEAR + i + 1)
      return [year, year]
    }),
  )
  const [errors, setErrors] = useState<Errors>({})
  const [input, setInput] = useState<PropertyInput>(initialInput)
  const [result, setResult] = useState<EstimateResult | null>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<DataErrorCode | null>(null)
  const [saved, setSaved] = useState(false)

  const addressMatch = matchRegion(market, form.address)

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
  const err = (field: ErrorField) => (errors[field] ? errorText(field, t) : undefined)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
    setSaved(false)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const { input: parsed, errors: found } = validate(form)
    setErrors(found)
    if (!parsed) {
      const first = (['address', 'area', 'rooms', 'yearBuilt', 'floor', 'stationKm'] as ErrorField[]).find((key) => found[key])
      if (first) document.getElementById(first)?.focus()
      return
    }
    if (pending) return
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
        <p className="eyebrow">{benchmark ? t.estimate.eyebrow(benchmark.anchorYear) : t.estimate.eyebrowGeneric(regionLabel(market.national.name, t))}</p>
        <h1 className="page-title">{benchmark ? t.estimate.title : t.estimate.titleGeneric}</h1>
        <p className="hero-lead">{benchmark ? t.benchmark.calculation : t.estimate.subtitle(market.dataMode === 'synthetic' ? null : market.national.name)}</p>
      </PhotoHero>

      <ContourBackdrop>
        <div className="container overlap estimate-layout">
          <form className="panel form-card a-up" onSubmit={handleSubmit} noValidate aria-labelledby="form-title">
            <h2 id="form-title" className="panel__title">
              {benchmark ? t.estimate.formTitleBenchmark : t.estimate.formTitle}
            </h2>

            {!benchmark &&
              (pickList ? (
                <Field label={t.estimate.region} id="address">
                  <RegionSelect id="address" market={market} value={form.address} onChange={(v) => update('address', v)} />
                </Field>
              ) : (
                <Field
                  label={t.estimate.address}
                  id="address"
                  error={err('address')}
                  hint={!errors.address && form.address.trim().length >= 3 && !addressMatch.matched ? t.estimate.addressUnknown : undefined}
                >
                  {(describedBy) => (
                    <input
                      id="address"
                      className="input"
                      value={form.address}
                      onChange={(e) => update('address', e.target.value)}
                      autoComplete="street-address"
                      aria-invalid={Boolean(errors.address)}
                      aria-describedby={describedBy}
                    />
                  )}
                </Field>
              ))}

            <Field label={t.estimate.area} id="area" error={err('area')} hint={t.estimate.areaHint}>
              {(describedBy) => (
                <div className="input-unit">
                  <input
                    id="area"
                    className="input"
                    inputMode="decimal"
                    value={form.area}
                    onChange={(e) => update('area', e.target.value)}
                    aria-invalid={Boolean(errors.area)}
                    aria-describedby={describedBy}
                  />
                  <span aria-hidden="true">m²</span>
                </div>
              )}
            </Field>

            {benchmark && (
              <div className="field">
                <p className="field__label">{t.location}</p>
                <p className="field__static">{t.benchmark.coverage}</p>
                <p className="field__hint">{t.estimate.locationNote}</p>
              </div>
            )}

            {!benchmark && (
              <div className="form-grid">
                {shows('type') && (
                  <Field label={t.estimate.type} id="type">
                    <Select id="type" value={form.type} onChange={(v) => update('type', v as PropertyType)} options={t.propertyTypes} />
                  </Field>
                )}
                <Field label={t.rooms} id="rooms" error={err('rooms')}>
                  {(describedBy) => (
                    <input id="rooms" className="input" inputMode="numeric" value={form.rooms} onChange={(e) => update('rooms', e.target.value)} aria-invalid={Boolean(errors.rooms)} aria-describedby={describedBy} />
                  )}
                </Field>
                <Field label={t.yearBuilt} id="yearBuilt" error={err('yearBuilt')}>
                  {(describedBy) => (
                    <input id="yearBuilt" className="input" inputMode="numeric" value={form.yearBuilt} onChange={(e) => update('yearBuilt', e.target.value)} aria-invalid={Boolean(errors.yearBuilt)} aria-describedby={describedBy} />
                  )}
                </Field>
                {shows('condition') && (
                  <Field label={t.estimate.condition} id="condition">
                    <Select id="condition" value={form.condition} onChange={(v) => update('condition', v as Condition)} options={t.conditions} />
                  </Field>
                )}
                {showFloor && (
                  <Field label={t.estimate.floor} id="floor" error={err('floor')}>
                    {(describedBy) => (
                      <input
                        id="floor"
                        className="input"
                        inputMode="numeric"
                        value={form.type === 'haus' ? '–' : form.floor}
                        disabled={form.type === 'haus'}
                        onChange={(e) => update('floor', e.target.value)}
                        aria-invalid={Boolean(errors.floor)}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>
                )}
              </div>
            )}
            {fixedNote && <p className="field__hint">{fixedNote}</p>}

            <Field label={t.estimate.horizon} id="horizon">
              <Select id="horizon" value={String(targetYear)} onChange={(v) => setTargetYear(Number(v))} options={yearOptions} />
            </Field>

            {benchmark && <p className="form-note">{t.estimate.excluded}</p>}

            {(shows('balcony') || shows('garden') || shows('stationKm')) && (
              <details className="more">
                <summary>
                  {t.estimate.more}
                  <IconChevronDown size={18} className="more__chevron" />
                </summary>
                <div className="more__body">
                  {shows('balcony') && (
                    <label className="check">
                      <input type="checkbox" checked={form.balcony} onChange={(e) => update('balcony', e.target.checked)} />
                      {t.estimate.balcony}
                    </label>
                  )}
                  {shows('garden') && (
                    <label className="check">
                      <input type="checkbox" checked={form.garden} onChange={(e) => update('garden', e.target.checked)} />
                      {t.estimate.garden}
                    </label>
                  )}
                  {shows('stationKm') && (
                    <Field label={t.estimate.station} id="stationKm" error={err('stationKm')}>
                      {(describedBy) => (
                        <input id="stationKm" className="input" inputMode="decimal" value={form.stationKm} onChange={(e) => update('stationKm', e.target.value)} aria-invalid={Boolean(errors.stationKm)} aria-describedby={describedBy} />
                      )}
                    </Field>
                  )}
                </div>
              </details>
            )}

            <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={pending} aria-busy={pending}>
              {pending ? t.estimate.computing : benchmark ? t.estimate.submitBenchmark : t.estimate.submit}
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

/** Last month of the observed price index, formatted; null without an index. */
function indexEndLabel(market: MarketSnapshot, format: (d: Date) => string): string | null {
  return market.priceIndex && !market.benchmark ? format(knownEnd(market)) : null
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
  const region = regionLabel(result.region.name, t)
  const inflation = result.inflation
  const factorFormat = new Intl.NumberFormat(t.locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  const notes = [
    result.warnings.includes('OUTSIDE_TRAINING_RANGE') && t.estimate.warnings.OUTSIDE_TRAINING_RANGE,
    !benchmark &&
      (result.projection || result.warnings.includes('VALUATION_AFTER_DATA_PERIOD')) &&
      t.estimate.warnings.VALUATION_AFTER_DATA_PERIOD(f.monthYear(periodEnd(market)), indexEndLabel(market, f.monthYear)),
  ].filter((x): x is string => Boolean(x))

  return (
    <>
      <section className="result-card on-dark a-up" aria-labelledby="result-title" style={{ animationDelay: '.15s' }}>
        <div className="result-card__head">
          <h2 id="result-title" className="result-card__title">
            <span className="tag">{benchmark ? t.estimate.tag : t.estimate.tagGeneric}</span>
            {benchmark ? t.estimate.resultMeta(area, benchmark.anchorYear) : `${area} · ${region}${result.regionMatched ? '' : t.estimate.notRecognized}`}
          </h2>
          <span className="result-card__date">{t.estimate.computedOn(f.dateLong(new Date(result.valuationDate)))}</span>
        </div>
        <p className="result-card__value">≈ {f.price(result.price)}</p>
        <p className="result-card__calc">
          {!benchmark
            ? t.estimate.perM2Line(f.euro(result.pricePerM2))
            : result.projection
              ? t.estimate.calcLineProjected(f.euro(result.region.pricePerM2), area, factorFormat.format(result.projection.factor), f.euro(result.price))
              : t.estimate.calcLine(f.euro(result.region.pricePerM2), area, f.euro(result.price))}
        </p>
        {benchmark && result.projection && (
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
              <strong>{t.estimate.noRange}</strong> {benchmark ? t.estimate.noRangeBenchmark : t.estimate.noRangeGeneric}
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
          marker={{ index: chart.knownIndex, label: benchmark ? t.estimate.lastReport : t.estimate.lastData }}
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
          {benchmark ? t.estimate.scenarioNote : t.focus.forecast.caveat}
        </p>
      </section>

      <Calculation result={result} input={input} market={market} />

      {!benchmark && market.metrics && <ModelQuality result={result} market={market} />}

      <ScenarioTable result={result} fc={fc} />

      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </>
  )
}

function Calculation({ result, input, market }: { result: EstimateResult; input: PropertyInput; market: MarketSnapshot }) {
  const { t, f } = useI18n()
  const benchmark = market.benchmark
  const region = regionLabel(result.region.name, t)
  const factor = new Intl.NumberFormat(t.locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  const factorRows = [
    ...result.factors.filter((x) => Math.abs(x.factor - 1) > 0.0005).map((x) => ({ key: x.key as string, label: t.focus.factors[x.key], factor: x.factor })),
    ...(Math.abs(result.marketFactor - 1) > 0.0005 ? [{ key: 'market', label: benchmark ? t.estimate.marketRow : t.focus.marketFactor, factor: result.marketFactor }] : []),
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
          {benchmark ? (
            <>
              <tr>
                <th scope="row">{t.livingArea}</th>
                <td>{f.int(input.area)} m²</td>
              </tr>
              <tr>
                <th scope="row">{t.estimate.anchorRow(benchmark.anchorYear)}</th>
                <td>× {f.euro(result.region.pricePerM2)}</td>
              </tr>
            </>
          ) : (
            <tr>
              <th scope="row">
                {t.focus.base(region)}{' '}
                <span className="muted">
                  ({f.euro(result.region.pricePerM2)} × {f.int(input.area)} m²)
                </span>
              </th>
              <td>{f.euro(result.basePrice)}</td>
            </tr>
          )}
          {factorRows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>
                {benchmark ? `× ${factor.format(row.factor)}` : f.percent(row.factor - 1)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{benchmark ? t.estimate.resultRow : t.estimate.resultRowGeneric}</th>
            <td>{f.euro(result.price)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="panel__note">
        {t.estimate.source}:{' '}
        {benchmark ? (
          <a href={benchmark.anchorSourceUrl}>
            {market.source.name}, {t.benchmark.anchorSource} {benchmark.anchorYear}
          </a>
        ) : market.source.url ? (
          <a href={market.source.url}>{market.source.name}</a>
        ) : (
          market.source.name
        )}{' '}
        · {market.source.license}.{' '}
        {result.inflation && (
          <>
            {t.estimate.inflationSource}:{' '}
            <a href={result.inflation.sourceUrl}>{result.inflation.sourceName}</a>.
          </>
        )}
        {!benchmark && ` ${t.focus.factorNote}`}
      </p>
    </section>
  )
}

function ModelQuality({ result, market }: { result: EstimateResult; market: MarketSnapshot }) {
  const { t, f } = useI18n()
  const metrics = market.metrics
  if (!metrics) return null
  const growth = regionalGrowth(market, result.region, new Date(result.valuationDate))
  const trend = growth === null ? t.estimate.noGrowth : t.estimate.trend[marketTrend(growth.rate)]
  const note = market.dataMode === 'public' ? t.focus.publicNote(market.source.name) : t.focus.syntheticNote
  return (
    <section className="panel" aria-labelledby="quality-title">
      <h2 id="quality-title" className="panel__title">
        {t.estimate.metricsTitle}
      </h2>
      <dl className="metric-grid">
        <div className="metric">
          <dt>{t.focus.r2}</dt>
          <dd>{f.r2(metrics.r2)}</dd>
          <p>{t.focus.r2Text}</p>
        </div>
        <div className="metric">
          <dt>{t.focus.mae}</dt>
          <dd>≈ {f.price(metrics.mae)}</dd>
          <p>{t.focus.maeText}</p>
        </div>
        <div className="metric">
          <dt>{t.estimate.market}</dt>
          <dd className="metric__text">{trend}</dd>
          {growth && (
            <p>
              ≈ {f.percent(growth.rate)} {t.estimate.perYearSince(growth.years)}
            </p>
          )}
        </div>
      </dl>
      <p className="panel__note">{note}</p>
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

/** Listed regions, grouped by city ("Seattle" → 98103, 98105, …). */
function RegionSelect({ id, market, value, onChange }: { id: string; market: MarketSnapshot; value: string; onChange: (v: string) => void }) {
  const groupId = useId()
  return (
    <div className="select">
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {regionGroups(market).map((group) => {
          const options = group.regions.map(({ region, label }) => (
            <option key={region.id} value={region.name}>
              {group.label ? `${group.label} ${label}` : label}
            </option>
          ))
          return group.label && group.regions.length > 1 ? (
            <optgroup key={`${groupId}-${group.label}`} label={group.label}>
              {options}
            </optgroup>
          ) : (
            options
          )
        })}
      </select>
      <IconChevronDown size={18} />
    </div>
  )
}
