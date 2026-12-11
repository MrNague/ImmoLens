import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import Hero from '../components/Hero'
import LineChart from '../components/LineChart'
import FocusCard from '../components/FocusCard'
import {
  IconBars,
  IconChevronDown,
  IconHome,
  IconPin,
  IconSparkle,
  IconTarget,
  IconTrend,
} from '../components/Icons'
import type { Condition, DataErrorCode, EstimateResult, FixedField, FixedInputs, InflationInfo, MarketSnapshot, PropertyInput, PropertyType, RealPrice } from '../data/contract'
import { DataSourceError } from '../data/contract'
import {
  FORECAST_DAMPING,
  FORECAST_LAST_YEAR,
  forecast,
  forecastAt,
  knownEnd,
  longRun,
  projectedFrom,
  marketTrend,
  matchRegion,
  periodEnd,
  regionGroups,
  regionalGrowth,
  regionalMedian,
  valueSeries,
  estimateSeries,
} from '../data/market'
import type { Forecast } from '../data/market'
import { exampleInput } from '../data/history'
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
const DEFAULT_TARGET_YEAR = Math.min(CURRENT_YEAR + 5, FORECAST_LAST_YEAR)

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
      return '15 – 500 m²'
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
    area: String(input.area),
    rooms: String(input.rooms),
    yearBuilt: String(input.yearBuilt),
    floor: String(input.floor),
    stationKm: String(input.stationKm),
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
  onEstimate: (input: PropertyInput, result: EstimateResult) => void
}

export default function Estimate({ initialInput, onEstimate }: EstimateProps) {
  const { t } = useI18n()
  const { market, source } = useMarket()
  const pickList = market.dataMode !== 'synthetic' && market.regions.length > 0
  const benchmark = market.benchmark
  const fixed = market.fixedInputs ?? {}
  const shows = (key: keyof FixedInputs) => fixed[key] === undefined
  const showFloor = shows('floor') && shows('type')
  const mainFields = 4 + (shows('type') ? 1 : 0) + (showFloor ? 1 : 0) + (shows('condition') ? 0 : -1)
  const fixedNote = benchmark ? t.benchmark.explanation : t.estimate.fixedNote(fixed.type ?? null, hiddenFields(fixed))
  const [form, setForm] = useState<FormState>(() => {
    const state = toForm(withFixed(initialInput, fixed))
    return pickList ? { ...state, address: regionName(market, state.address) } : state
  })
  const [targetYear, setTargetYear] = useState(DEFAULT_TARGET_YEAR)
  const yearOptions = Object.fromEntries(
    Array.from({ length: Math.max(1, FORECAST_LAST_YEAR - CURRENT_YEAR) }, (_, i) => {
      const year = String(CURRENT_YEAR + i + 1)
      return [year, year]
    }),
  )
  const [errors, setErrors] = useState<Errors>({})
  const [moreOpen, setMoreOpen] = useState(false)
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
    if (!parsed || pending) return
    setPending(true)
    setFailure(null)
    try {
      const value = await source.estimate(parsed, market)
      setInput(parsed)
      setResult(value)
      onEstimate(parsed, value)
      setSaved(true)
    } catch (error) {
      setFailure(error instanceof DataSourceError ? error.code : 'network')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Hero
        title={
          <>
            {t.estimate.title1}
            <br />
            {t.estimate.title2}
            <span className="accent">{t.estimate.titleAccent}</span>
          </>
        }
        subtitle={benchmark ? t.benchmark.calculation : (
          <>
            {t.estimate.subtitle(market.dataMode === 'synthetic' ? null : market.national.name)}
            <span className="hide-mobile">{t.estimate.subtitleTail}</span>.
          </>
        )}
      />

      <div className="container page">
        <div className="estimate-grid">
          <form className="card property-form" onSubmit={handleSubmit} noValidate aria-labelledby="form-title">
            <h2 id="form-title" className="card__title card__title--icon card__title--lg">
              <IconHome size={26} /> {t.estimate.formTitle}
            </h2>

            {benchmark ? <p>{t.benchmark.title}</p> : pickList ? (
              <Field label={t.estimate.region} id="address" className="field--full">
                <RegionSelect id="address" market={market} value={form.address} onChange={(v) => update('address', v)} />
              </Field>
            ) : (
            <Field label={t.estimate.address} id="address" error={err('address')} className="field--full">
              <div className="input-icon">
                <input
                  id="address"
                  value={form.address}
                  onChange={(e) => update('address', e.target.value)}
                  autoComplete="street-address"
                  aria-invalid={Boolean(errors.address)}
                />
                <IconPin size={20} />
              </div>
              {!errors.address && form.address.trim().length >= 3 && !addressMatch.matched && (
                <p className="field__hint">{t.estimate.addressUnknown}</p>
              )}
            </Field>
            )}

            <div className={`form-row${mainFields === 4 ? ' form-row--pairs' : ''}`}>
              {shows('type') && (
                <Field label={t.estimate.type} mobileLabel={t.estimate.typeShort} id="type">
                  <Select id="type" value={form.type} onChange={(v) => update('type', v as PropertyType)} options={t.propertyTypes} />
                </Field>
              )}
              <Field label={t.estimate.area} mobileLabel={t.estimate.areaShort} id="area" error={err('area')}>
                <input id="area" inputMode="decimal" value={form.area} onChange={(e) => update('area', e.target.value)} aria-invalid={Boolean(errors.area)} />
              </Field>
              {!benchmark && <>
              <Field label={t.rooms} id="rooms" error={err('rooms')}>
                <input id="rooms" inputMode="numeric" value={form.rooms} onChange={(e) => update('rooms', e.target.value)} aria-invalid={Boolean(errors.rooms)} />
              </Field>
              <Field label={t.yearBuilt} id="yearBuilt" error={err('yearBuilt')}>
                <input id="yearBuilt" inputMode="numeric" value={form.yearBuilt} onChange={(e) => update('yearBuilt', e.target.value)} aria-invalid={Boolean(errors.yearBuilt)} />
              </Field>
              </>}
              {shows('condition') && (
                <Field label={t.estimate.condition} id="condition">
                  <Select id="condition" value={form.condition} onChange={(v) => update('condition', v as Condition)} options={t.conditions} />
                </Field>
              )}
              {showFloor && (
                <Field label={t.estimate.floor} id="floor" error={err('floor')}>
                  <input
                    id="floor"
                    inputMode="numeric"
                    value={form.type === 'haus' ? '–' : form.floor}
                    disabled={form.type === 'haus'}
                    onChange={(e) => update('floor', e.target.value)}
                    aria-invalid={Boolean(errors.floor)}
                  />
                </Field>
              )}
            </div>
            {fixedNote && <p className="field__hint form-note">{fixedNote}</p>}

            <Field label={t.estimate.horizon} id="horizon" className="field--full">
              <Select id="horizon" value={String(targetYear)} onChange={(v) => setTargetYear(Number(v))} options={yearOptions} />
            </Field>

            {(shows('balcony') || shows('garden') || shows('stationKm')) && (
            <div className={`more${moreOpen ? ' more--open' : ''}`}>
              <button type="button" className="more__toggle" aria-expanded={moreOpen} aria-controls="more-fields" onClick={() => setMoreOpen((v) => !v)}>
                <IconSparkle size={18} />
                <span>
                  {t.estimate.more} <span className="hide-mobile">{t.estimate.optional}</span>
                </span>
                <IconChevronDown size={20} className="more__chevron" />
              </button>
              {moreOpen && (
                <div id="more-fields" className="more__body">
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
                      <input id="stationKm" inputMode="decimal" value={form.stationKm} onChange={(e) => update('stationKm', e.target.value)} aria-invalid={Boolean(errors.stationKm)} />
                    </Field>
                  )}
                </div>
              )}
            </div>
            )}

            <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={pending} aria-busy={pending}>
              <IconSparkle size={20} />
              {pending ? t.estimate.computing : t.estimate.submit}
            </button>
            <p className={`form-status${failure ? ' form-status--error' : ''}`} role="status">
              {failure ? t.data.errors[failure] : saved ? t.estimate.saved : ''}
            </p>
          </form>

          {result ? (
            <Results result={result} input={input} market={market} targetYear={targetYear} />
          ) : (
            <div className="results">
              <section className="card data-status" role="status">
                {failure ? t.data.errors[failure] : t.estimate.computing}
              </section>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function Results({ result, input, market, targetYear }: { result: EstimateResult; input: PropertyInput; market: MarketSnapshot; targetYear: number }) {
  const { t, f } = useI18n()
  const metrics = market.metrics
  const date = new Date(result.valuationDate)
  const growth = regionalGrowth(market, result.region, date)
  const series = estimateSeries(market, result).slice(-60)
  const seriesProjected = projectedFrom(series)
  const region = regionLabel(result.region.name, t)
  const range = result.low === null || result.high === null ? null : `${f.price(result.low)} – ${f.price(result.high)}`
  const resultTitle = market.benchmark ? t.benchmark.title : t.estimate.resultLong
  const trend = growth === null ? t.estimate.noGrowth : t.estimate.trend[marketTrend(growth.rate)]
  const notes = [
    result.warnings.includes('OUTSIDE_TRAINING_RANGE') && t.estimate.warnings.OUTSIDE_TRAINING_RANGE,
    !market.benchmark && (result.projection || result.warnings.includes('VALUATION_AFTER_DATA_PERIOD')) &&
      t.estimate.warnings.VALUATION_AFTER_DATA_PERIOD(f.monthYear(periodEnd(market)), indexEndLabel(market, f.monthYear)),
  ].filter((x): x is string => Boolean(x))

  return (
    <div className="results" aria-live="polite">
      <FocusCard
        className="card card--tint result-hero"
        title={resultTitle}
        headline={
          <>
            <p className="fd-big">≈ {f.price(result.price)}</p>
            <p className="fd-sub">≈ {f.perM2(result.pricePerM2)}</p>
          </>
        }
        detail={<PriceDetail result={result} input={input} />}
      >
        <h2 className="card__title card__title--lg">
          <span className="label-long">{resultTitle}</span>
          <span className="label-short">{market.benchmark ? resultTitle : t.estimate.resultShort}</span>
        </h2>
        <div className="result-hero__body">
          <IconHome size={56} className="result-hero__icon" />
          <div>
            <p className="result-hero__value">≈ {f.price(result.price)}</p>
            <p className="result-hero__sub">≈ {f.perM2(result.pricePerM2)}</p>
            <RealPriceLine price={result.real} inflation={result.inflation} />
            {result.projection && !market.benchmark && (
              <p className="fd-note">{t.estimate.projectedNote(f.monthYear(result.projection.from), indexEndLabel(market, f.monthYear))}</p>
            )}
          </div>
        </div>
        <HouseArt />
      </FocusCard>

      <ForecastCard result={result} targetYear={targetYear} />

      {metrics && range && <div className="metric-row">
        <FocusCard
          className="card metric"
          title={t.estimate.priceRange}
          headline={<p className="fd-big fd-big--sm">{range}</p>}
          detail={<RangeDetail result={result} />}
        >
          <Metric icon={<IconBars />} label={t.estimate.priceRange} value={range} small />
        </FocusCard>
        <FocusCard
          className="card metric"
          title={t.estimate.r2}
          headline={<p className="fd-big">R² = {f.r2(metrics.r2)}</p>}
          detail={<R2Detail />}
        >
          <Metric icon={<IconTarget />} label={t.estimate.r2} shortLabel="R²" value={f.r2(metrics.r2)} />
        </FocusCard>
        <FocusCard
          className="card metric"
          title={t.estimate.mae}
          headline={<p className="fd-big">≈ {f.price(metrics.mae)}</p>}
          detail={<MaeDetail price={result.price} />}
        >
          <Metric icon={<IconTrend />} label={t.estimate.mae} shortLabel="MAE" value={`≈ ${f.price(metrics.mae)}`} />
        </FocusCard>
      </div>}

      <FocusCard
        className="card market"
        title={t.estimate.market}
        headline={
          <p className="fd-lead">
            {region} – {trend}
          </p>
        }
        detail={<MarketDetail result={result} input={input} />}
      >
        <IconPin size={26} className="market__icon" />
        <div className="market__text">
          <h3>{t.estimate.market}</h3>
          <p>
            {region}
            {result.regionMatched ? '' : t.estimate.notRecognized} – {trend}
            {growth !== null && (
              <>
                <br />(≈ {f.percent(growth.rate)} {t.estimate.perYear(growth.years)})
              </>
            )}
          </p>
        </div>
        <div className="market__chart">
          <LineChart
            ariaLabel={t.estimate.sparkAria}
            points={series}
            height={64}
            showYAxis={false}
            showGrid={false}
            smooth
            forecastFrom={seriesProjected}
            activeIndex={series.length - 1}
          />
        </div>
      </FocusCard>

      {notes.length > 0 && (
        <ul className="estimate-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------- forecast ---------- */

interface ForecastChart {
  points: { date: Date; value: number }[]
  band: ({ low: number; high: number } | null)[]
  forecastFrom: number
  xTicks: { index: number; label: string }[]
}

/** Last two years of data, then the forecast up to `until`, with its range. */
function forecastChart(market: MarketSnapshot, result: EstimateResult, fc: Forecast, until: Date): ForecastChart {
  const history = (fc.history ?? valueSeries(market, result.region, fc.startValue, fc.start)).slice(-24)
  const target = forecastAt(fc, until)
  const ahead = fc.points.slice(0, fc.points.indexOf(target) + 1)
  const points = [...history, ...ahead]
  const firstProjected = ahead.findIndex((p) => p.projected)
  const years = points.length / 12
  const every = years > 24 ? 10 : years > 10 ? 5 : 1
  return {
    points,
    band: [
      ...history.map((_, i) => (i === history.length - 1 && fc.startLow !== null && fc.startHigh !== null
        ? { low: fc.startLow, high: fc.startHigh } : null)),
      ...ahead.map(({ low, high }) => low !== null && high !== null ? { low, high } : null),
    ],
    // Data and observed index are drawn solid; the trend model from its first point on, dashed.
    forecastFrom: history.length + (firstProjected < 0 ? ahead.length : firstProjected),
    xTicks: points
      .map((p, index) => ({ index, date: p.date }))
      .filter(({ date }) => date.getMonth() === 0 && date.getFullYear() % every === 0)
      .map(({ index, date }) => ({ index, label: String(date.getFullYear()) })),
  }
}

/** Last month of the observed price index, formatted; null without an index. */
function indexEndLabel(market: MarketSnapshot, format: (d: Date) => string): string | null {
  return market.priceIndex ? format(knownEnd(market)) : null
}

/** Same month as today in the target year. */
function targetDate(year: number): Date {
  return new Date(year, new Date().getMonth(), 1)
}

function ForecastCard({ result, targetYear }: { result: EstimateResult; targetYear: number }) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const fc = result.forecast ?? forecast(market, result)
  const target = forecastAt(fc, targetDate(targetYear))
  const chart = forecastChart(market, result, fc, targetDate(targetYear))
  const range = target.low === null || target.high === null ? null : `${f.price(target.low)} – ${f.price(target.high)}`

  return (
    <FocusCard
      className="card card--tint forecast"
      title={t.estimate.forecastTitle(targetYear)}
      headline={
        <>
          <p className="fd-big">≈ {f.price(target.value)}</p>
          {range && <p className="fd-sub">{range}</p>}
        </>
      }
      detail={<ForecastDetail result={result} fc={fc} />}
    >
      <div className="forecast__head">
        <div>
          <h2 className="card__title card__title--icon">
            <IconTrend size={24} /> {t.estimate.forecastTitle(targetYear)}
          </h2>
          <p className="forecast__value">≈ {f.price(target.value)}</p>
          <RealPriceLine price={target.real} inflation={result.inflation} />
          {range && <p className="forecast__sub">{range}</p>}
          <p className="fd-note">{market.benchmark ? t.benchmark.forecast : t.estimate.forecastRate(f.percent(fc.rate), f.percent(longRun(market).growth))}</p>
        </div>
        <div className="forecast__chart">
          <LineChart
            ariaLabel={market.benchmark ? t.benchmark.chart : t.estimate.forecastAria}
            points={chart.points}
            band={chart.band}
            forecastFrom={chart.forecastFrom}
            xTicks={chart.xTicks}
            height={150}
            showYAxis={false}
            showGrid={false}
            smooth
            activeIndex={chart.points.length - 1}
          />
        </div>
      </div>
    </FocusCard>
  )
}

function RealPriceLine({ price, inflation }: { price?: RealPrice | null; inflation?: InflationInfo }) {
  const { t, f } = useI18n()
  const pct = usePlainPercent()
  if (!price || !inflation) return null
  const basis = price.source === 'observed'
    ? t.inflation.observed
    : t.inflation.assumption(pct(inflation.assumedRate))
  return (
    <p className="fd-note">
      ≈ {f.price(price.price)} {t.inflation.inReferenceEuros(inflation.referenceYear)} · {basis}
    </p>
  )
}

/** Today, the next five years, then every five years up to FORECAST_LAST_YEAR. */
function milestoneYears(): number[] {
  const years = new Set<number>()
  for (let i = 1; i <= 5; i++) years.add(CURRENT_YEAR + i)
  for (let y = Math.ceil((CURRENT_YEAR + 6) / 5) * 5; y <= FORECAST_LAST_YEAR; y += 5) years.add(y)
  return [...years].filter((y) => y <= FORECAST_LAST_YEAR).sort((a, b) => a - b)
}

function ForecastDetail({ result, fc }: { result: EstimateResult; fc: Forecast }) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const pct = usePlainPercent()
  const chart = forecastChart(market, result, fc, targetDate(FORECAST_LAST_YEAR))
  const lr = longRun(market)
  const hasRange = result.low !== null && result.high !== null
  return (
    <>
      <LineChart
        ariaLabel={market.benchmark ? t.benchmark.chart : t.estimate.forecastAria}
        points={chart.points}
        band={chart.band}
        forecastFrom={chart.forecastFrom}
        xTicks={chart.xTicks}
        formatY={f.price}
        smooth
        height={230}
      />
      <div className="fd-stats">
        <Stat label={t.focus.forecast.start(f.monthYear(fc.start))} value={`≈ ${f.price(fc.startValue)}`} />
        {market.priceIndex && <Stat label={t.focus.forecast.observedUntil} value={f.monthYear(fc.knownUntil)} />}
        <Stat label={t.focus.forecast.trend} value={`${f.percent(fc.rate)} p. a.`} />
        <Stat
          label={`${t.focus.forecast.longRun} (${lr.measured ? t.focus.forecast.longRunMeasured(lr.measured.fromYear, lr.measured.toYear) : t.focus.forecast.longRunAssumed})`}
          value={`${f.percent(lr.growth)} p. a.`}
        />
      </div>
      <table className="fd-table">
        <thead>
          <tr>
            <th scope="col">{t.focus.forecast.year}</th>
            <th scope="col">{t.focus.forecast.value}</th>
            {hasRange && <th scope="col">{t.focus.forecast.range}</th>}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t.focus.forecast.today}</td>
            <td>≈ {f.price(result.price)}</td>
            {result.low !== null && result.high !== null && <td>{f.price(result.low)} – {f.price(result.high)}</td>}
          </tr>
          {milestoneYears().map((year) => {
            const p = forecastAt(fc, targetDate(year))
            return (
              <tr key={year}>
                <td>{year}</td>
                <td>≈ {f.price(p.value)}</td>
                {p.low !== null && p.high !== null && <td>{f.price(p.low)} – {f.price(p.high)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="fd-note">
        {market.benchmark ? t.benchmark.forecast : t.focus.forecast.method({
          years: fc.rateYears,
          damping: pct(FORECAST_DAMPING),
          longRun: pct(lr.growth),
          measured: lr.measured ? t.focus.forecast.longRunMeasured(lr.measured.fromYear, lr.measured.toYear) : null,
          indexEnd: indexEndLabel(market, f.monthYear),
        })}
      </p>
      {market.priceIndex && (
        <p className="fd-note">
          {market.priceIndex.source.name}
          {market.priceIndex.source.license ? ` · ${market.priceIndex.source.license}` : ''}
        </p>
      )}
      {result.inflation && (
        <p className="fd-note">
          <a href={result.inflation.sourceUrl}>{result.inflation.sourceName}</a>
          {' · '}{t.inflation.methodology(f.monthYear(result.inflation.observedUntil))}
        </p>
      )}
      <p className="fd-note">{t.focus.forecast.caveat}</p>
      <DataNote />
    </>
  )
}

/* ---------- details shown in the enlarged boxes ---------- */

function usePlainPercent() {
  const { t } = useI18n()
  const fmt = new Intl.NumberFormat(t.locale, { style: 'percent', maximumFractionDigits: 1 })
  return (v: number) => fmt.format(v)
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="fd-stat">
      <p className="fd-stat__label">{label}</p>
      <p className="fd-stat__value">{value}</p>
    </div>
  )
}

function PriceDetail({ result, input }: { result: EstimateResult; input: PropertyInput }) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const region = regionLabel(result.region.name, t)
  const base = result.basePrice
  const marketIndex = result.marketFactor
  const rows = [
    ...result.factors
      .filter((x) => Math.abs(x.factor - 1) > 0.0005)
      .map((x) => ({ key: x.key as string, label: t.focus.factors[x.key], factor: x.factor })),
    { key: 'market', label: t.focus.marketFactor, factor: marketIndex },
    ...(result.projection
      ? [{ key: 'projection', label: t.focus.projectionFactor(f.monthYear(result.projection.from)), factor: result.projection.factor }]
      : []),
  ]

  return (
    <>
      <div className="fd-stats">
        <Stat label={t.focus.valuationDate} value={f.dateLong(new Date(result.valuationDate))} />
        <Stat label={t.focus.region} value={`${region} · ${result.region.state}`} />
        <Stat label={t.location} value={result.regionMatched ? t.focus.recognized : t.focus.notRecognized} />
      </div>

      <h3 className="fd-heading">{t.focus.composition}</h3>
      <ol className="fd-breakdown">
        <li className="fd-breakdown__row fd-breakdown__row--base">
          <span>
            {market.benchmark ? t.benchmark.anchor : t.focus.base(region)}
            <small>
              {f.euro(result.region.pricePerM2)} × {f.int(input.area)} m²
            </small>
          </span>
          <strong>{f.price(base)}</strong>
        </li>
        {rows.map((row) => {
          const delta = row.factor - 1
          return (
            <li key={row.key} className="fd-breakdown__row">
              <span>{row.label}</span>
              <span className="fd-bar" aria-hidden="true">
                <span
                  className={`fd-bar__fill ${delta >= 0 ? 'fd-bar__fill--up' : 'fd-bar__fill--down'}`}
                  style={{ width: `${Math.min(100, (Math.abs(delta) / 0.15) * 100)}%` }}
                />
              </span>
              <strong className={delta >= 0 ? 'text-up' : 'text-down'}>{f.percent(delta)}</strong>
            </li>
          )
        })}
        <li className="fd-breakdown__row fd-breakdown__row--total">
          <span>{t.focus.result}</span>
          <strong>≈ {f.price(result.price)}</strong>
        </li>
      </ol>
      <p className="fd-note">{market.benchmark ? t.benchmark.explanation : t.focus.factorNote}</p>
    </>
  )
}

function RangeDetail({ result }: { result: EstimateResult }) {
  const { t, f } = useI18n()
  if (result.low === null || result.high === null) return null
  const position = ((result.price - result.low) / (result.high - result.low)) * 100
  return (
    <>
      <div className="fd-range" aria-hidden="true">
        <div className="fd-range__track" />
        <div className="fd-range__marker" style={{ left: `${position}%` }}>
          <span>{t.focus.estimateMarker}</span>
        </div>
      </div>
      <div className="fd-stats">
        <Stat label={t.focus.low} value={f.price(result.low)} />
        <Stat label={t.focus.estimateMarker} value={`≈ ${f.price(result.price)}`} />
        <Stat label={t.focus.high} value={f.price(result.high)} />
        <Stat
          label={t.focus.width}
          value={`${f.percent(result.low / result.price - 1)} / ${f.percent(result.high / result.price - 1)}`}
        />
      </div>
      <p className="fd-note">{t.focus.rangeText}</p>
    </>
  )
}

function R2Detail() {
  const { t, f } = useI18n()
  const pct = usePlainPercent()
  const { market } = useMarket()
  const metrics = market.metrics
  if (!metrics) return null
  return (
    <>
      <div className="fd-gauge" aria-hidden="true">
        <span style={{ width: `${Math.max(0, metrics.r2) * 100}%` }} />
      </div>
      <p className="fd-lead">{t.focus.explained(pct(metrics.r2))}</p>
      <div className="fd-stats">
        <Stat label={t.focus.trainSize} value={f.int(metrics.trainSize)} />
        <Stat label={t.focus.testSize} value={f.int(metrics.testSize)} />
        <Stat label="RMSE" value={`≈ ${f.euro(metrics.rmse)}`} />
      </div>
      <p className="fd-note">{t.focus.r2Text}</p>
      <DataNote />
    </>
  )
}

function MaeDetail({ price }: { price: number }) {
  const { t, f } = useI18n()
  const pct = usePlainPercent()
  const { market } = useMarket()
  const metrics = market.metrics
  if (!metrics) return null
  return (
    <>
      <div className="fd-stats">
        <Stat label="MAE" value={`≈ ${f.euro(metrics.mae)}`} />
        <Stat label="RMSE" value={`≈ ${f.euro(metrics.rmse)}`} />
        <Stat label={t.focus.maeRelative} value={`≈ ${pct(metrics.mae / price)}`} />
      </div>
      <p className="fd-note">{t.focus.maeText}</p>
      <DataNote />
    </>
  )
}

function DataNote() {
  const { t } = useI18n()
  const { market } = useMarket()
  return <p className="fd-note">{market.benchmark ? t.benchmark.explanation : market.dataMode === 'public' ? t.focus.publicNote(market.source.name) : t.focus.syntheticNote}</p>
}

function MarketDetail({ result, input }: { result: EstimateResult; input: PropertyInput }) {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const date = new Date(result.valuationDate)
  const growth = regionalGrowth(market, result.region, date)
  const nationalGrowth = regionalGrowth(market, market.national, date)
  const all = estimateSeries(market, result)
  const series = all.slice(-61)
  const last = all[all.length - 1].value
  const yearAgo = all[Math.max(0, all.length - 13)].value
  const xTicks = series
    .map((p, index) => ({ index, date: p.date }))
    .filter(({ date }) => date.getMonth() === 0)
    .map(({ index, date }) => ({ index, label: String(date.getFullYear()) }))

  return (
    <>
      <LineChart
        ariaLabel={t.focus.chartAria}
        points={series}
        xTicks={xTicks}
        formatY={f.price}
        smooth
        forecastFrom={projectedFrom(series)}
        activeIndex={series.length - 1}
        height={230}
      />
      <div className="fd-stats">
        <Stat label={t.focus.growth5(growth?.years ?? 5)} value={growth === null ? '–' : f.percent(growth.rate)} />
        <Stat label={t.focus.change12} value={f.percent(last / yearAgo - 1)} />
        <Stat label={t.focus.national} value={nationalGrowth === null ? '–' : f.percent(nationalGrowth.rate)} />
        {!market.benchmark && <Stat label={t.focus.regionalMedian} value={f.price(regionalMedian(market, result.region, input, date))} />}
        <Stat label={market.benchmark ? t.benchmark.anchor : t.focus.basePerM2} value={f.euro(result.region.pricePerM2)} />
      </div>
    </>
  )
}

function Metric({ icon, label, shortLabel, value, small }: { icon: ReactNode; label: string; shortLabel?: string; value: string; small?: boolean }) {
  return (
    <>
      <span className="metric__icon">{icon}</span>
      <div>
        <p className="metric__label">
          {shortLabel ? (
            <>
              <span className="label-long">{label}</span>
              <span className="label-short">{shortLabel}</span>
            </>
          ) : (
            label
          )}
        </p>
        <p className={`metric__value${small ? ' metric__value--sm' : ''}`}>{value}</p>
      </div>
    </>
  )
}

function Field({
  label,
  mobileLabel,
  id,
  error,
  className = '',
  children,
}: {
  label: string
  mobileLabel?: string
  id: string
  error?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>
        {mobileLabel ? (
          <>
            <span className="label-long">{label}</span>
            <span className="label-short">{mobileLabel}</span>
          </>
        ) : (
          label
        )}
      </label>
      {children}
      {error && <p className="field__error">{error}</p>}
    </div>
  )
}

function Select({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <div className="select">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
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
  return (
    <div className="select">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {regionGroups(market).map((group) => {
          const options = group.regions.map(({ region, label }) => (
            <option key={region.id} value={region.name}>
              {group.label ? `${group.label} ${label}` : label}
            </option>
          ))
          return group.label && group.regions.length > 1 ? (
            <optgroup key={group.label} label={group.label}>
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

/** Soft house illustration in the result card (decorative). */
function HouseArt() {
  return (
    <svg className="result-hero__art" viewBox="0 0 160 120" aria-hidden="true">
      <defs>
        <linearGradient id="roof" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6f9dff" />
          <stop offset="1" stopColor="#2f6bff" />
        </linearGradient>
      </defs>
      <path d="M20 58 80 12l60 46" fill="url(#roof)" opacity="0.85" />
      <rect x="32" y="56" width="96" height="58" rx="3" className="result-hero__art-wall" />
      <rect x="44" y="70" width="20" height="18" rx="2" fill="#bcd2ff" />
      <rect x="96" y="70" width="20" height="18" rx="2" fill="#bcd2ff" />
      <rect x="70" y="80" width="20" height="34" rx="2" fill="#9fbcf9" />
    </svg>
  )
}
