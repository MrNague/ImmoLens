/** Source-independent helpers over a MarketSnapshot (contract v1). */
import type { EstimateResult, EstimateWarning, MarketRegion, MarketSnapshot, PropertyInput } from './contract'
import { clamp } from '../utils/random'

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => UMLAUTS[c])
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
}

export interface RegionMatch {
  region: MarketRegion
  matched: boolean
}

/** Alias first, then the longest postal-code prefix; same rule as the backend. */
export function matchRegion(market: MarketSnapshot, address: string): RegionMatch {
  const text = address.toLowerCase()
  const folded = fold(address)

  for (const region of market.regions) {
    if (region.aliases.some((alias) => text.includes(alias) || folded.includes(alias))) {
      return { region, matched: true }
    }
  }

  const plz = /\b(\d{5})\b/.exec(text)?.[1]
  if (plz) {
    let best: MarketRegion | null = null
    let bestLength = 0
    for (const region of market.regions) {
      for (const prefix of region.plz) {
        if (plz.startsWith(prefix) && prefix.length > bestLength) {
          best = region
          bestLength = prefix.length
        }
      }
    }
    if (best) return { region: best, matched: true }
  }

  return { region: market.national, matched: false }
}

export function findRegion(market: MarketSnapshot, id: string): MarketRegion {
  return market.regions.find((r) => r.id === id) ?? market.national
}

function startOf(market: MarketSnapshot): { year: number; month: number } {
  const [year, month] = market.indexStart.split('-').map(Number)
  return { year, month: month - 1 }
}

export function indexLength(market: MarketSnapshot): number {
  return market.national.index.length
}

/** Unclamped month offset of a date from the start of the index. */
export function monthOffset(market: MarketSnapshot, date: Date): number {
  const start = startOf(market)
  return (date.getFullYear() - start.year) * 12 + date.getMonth() - start.month
}

/** Month position in the index; dates past the data period use the last month. */
export function monthIndex(market: MarketSnapshot, date: Date): number {
  return clamp(monthOffset(market, date), 0, indexLength(market) - 1)
}

export function monthDate(market: MarketSnapshot, month: number): Date {
  const start = startOf(market)
  return new Date(start.year, start.month + month, 1)
}

export function periodEnd(market: MarketSnapshot): Date {
  return monthDate(market, indexLength(market) - 1)
}

export interface SeriesPoint {
  date: Date
  value: number
  /** After the end of the data: carried forward by the trend model, not observed. */
  projected: boolean
}

/**
 * Value of a property month by month up to `date`, anchored on its price at `date`.
 * Months after the data period follow the trend model (see `marketLevel`).
 */
export function valueSeries(market: MarketSnapshot, region: MarketRegion, price: number, date: Date): SeriesPoint[] {
  const now = Math.max(0, monthOffset(market, date))
  const last = indexLength(market) - 1
  const anchor = marketLevel(market, region, now)
  const points: SeriesPoint[] = []
  for (let m = 0; m <= now; m++) {
    points.push({ date: monthDate(market, m), value: (price * marketLevel(market, region, m)) / anchor, projected: m > last })
  }
  return points
}

/** Index of the first projected point, or undefined when all points are data. */
export function projectedFrom(points: SeriesPoint[]): number | undefined {
  const index = points.findIndex((p) => p.projected)
  return index < 0 ? undefined : index
}

export interface Growth {
  /** Compound annual rate. */
  rate: number
  /** Whole years the rate is measured over (1–5). */
  years: number
}

/** Compound annual growth over up to five whole years; null with less than a year of data. */
export function regionalGrowth(market: MarketSnapshot, region: MarketRegion, date: Date = new Date()): Growth | null {
  const now = monthIndex(market, date)
  const years = Math.min(5, Math.floor(now / 12))
  if (years < 1) return null
  const then = now - years * 12
  return { rate: Math.pow(region.index[now] / region.index[then], 1 / years) - 1, years }
}

/** Typical price of a similar property in the region at `date`. */
export function regionalMedian(market: MarketSnapshot, region: MarketRegion, input: PropertyInput, date: Date): number {
  const perM2 =
    region.medianPerM2[input.type] ?? market.national.medianPerM2[input.type] ?? region.pricePerM2
  return perM2 * input.area * marketLevel(market, region, Math.max(0, monthOffset(market, date)))
}

export type MarketTrend = 'dynamic' | 'stable' | 'subdued' | 'declining'

export function marketTrend(growth: number): MarketTrend {
  if (growth >= 0.04) return 'dynamic'
  if (growth >= 0.015) return 'stable'
  if (growth >= 0) return 'subdued'
  return 'declining'
}

/** Warnings the frontend can derive itself (used by the synthetic source). */
export function deriveWarnings(market: MarketSnapshot, matched: boolean, date: Date): EstimateWarning[] {
  const warnings: EstimateWarning[] = []
  if (market.dataMode === 'synthetic') warnings.push('SYNTHETIC_DATA')
  if (!matched) warnings.push('REGION_NOT_RECOGNIZED')
  if (monthOffset(market, date) > indexLength(market) - 1) warnings.push('VALUATION_AFTER_DATA_PERIOD')
  return warnings
}

/* ---------- trend model: from the end of the data to 2050 ---------- */

/**
 * The data only trains and evaluates the model; values for today and later years are
 * carried forward from the last month of data by this trend model:
 *
 *   growth(t) = longRun + (recent − longRun) · DAMPING^t      (t in years after the data)
 *
 * `recent` is the region's year-over-year trend, blended with the national one by listing
 * count; it fades towards LONG_RUN_GROWTH, so far horizons follow the long-run rate.
 */
export const FORECAST_DAMPING = 0.85
/** Long-run annual price growth (nominal) the trend fades towards. An assumption until the data spans decades. */
export const LONG_RUN_GROWTH = 0.03
/** Uncertainty of the long-run rate itself (one standard deviation, per year). */
const LONG_RUN_SD = 0.01
/** Annual price volatility around the trend. */
const VOLATILITY = 0.05
/** Regions with this many listings get half their own trend, half the national one. */
const SHRINK = 300
/** 10 % / 90 % quantile of a normal distribution, matching the 10–90 % price range. */
const Z80 = 1.2816
/** Last year the app forecasts. */
export const FORECAST_LAST_YEAR = 2050

interface Trend {
  /** Log growth per year right after the data. */
  recent: number
  /** Uncertainty of `recent` (log, per year). */
  spread: number
  /** Whole years of data the recent trend is measured over (0: none, long-run only). */
  dataYears: number
}

/** Spread of the regional trends, used as the uncertainty of one region's trend. */
const trendSpread = new WeakMap<MarketSnapshot, number>()
function spreadOf(market: MarketSnapshot, end: Date): number {
  const cached = trendSpread.get(market)
  if (cached !== undefined) return cached
  const rates = market.regions
    .map((r) => regionalGrowth(market, r, end))
    .filter((g): g is Growth => g !== null)
    .map((g) => Math.log1p(g.rate))
  const mean = rates.reduce((a, b) => a + b, 0) / Math.max(1, rates.length)
  const sd = rates.length > 1 ? Math.sqrt(rates.reduce((a, b) => a + (b - mean) ** 2, 0) / (rates.length - 1)) : 0.03
  trendSpread.set(market, sd)
  return sd
}

const trends = new WeakMap<MarketRegion, Trend>()
function trendOf(market: MarketSnapshot, region: MarketRegion): Trend {
  const cached = trends.get(region)
  if (cached) return cached
  const end = periodEnd(market)
  const own = regionalGrowth(market, region, end)
  const national = regionalGrowth(market, market.national, end)
  let trend: Trend
  if (!own || !national) {
    trend = { recent: Math.log1p(LONG_RUN_GROWTH), spread: 0.03, dataYears: 0 }
  } else {
    const weight = region === market.national ? 1 : region.listings / (region.listings + SHRINK)
    trend = {
      recent: weight * Math.log1p(own.rate) + (1 - weight) * Math.log1p(national.rate),
      spread: spreadOf(market, end) * Math.sqrt(1 - weight),
      dataYears: own.years,
    }
  }
  trends.set(region, trend)
  return trend
}

const DECAY = -Math.log(FORECAST_DAMPING)

/** Log growth and its uncertainty `t` years after the last month of data. */
function growth(trend: Trend, t: number): { log: number; sigma: number } {
  const longRun = Math.log1p(LONG_RUN_GROWTH)
  const faded = (1 - Math.exp(-DECAY * t)) / DECAY
  return {
    log: longRun * t + (trend.recent - longRun) * faded,
    sigma: Math.sqrt(t * VOLATILITY ** 2 + (trend.spread * faded) ** 2 + (LONG_RUN_SD * t) ** 2),
  }
}

/** Price level of a region at a month offset: the index inside the data, the trend model after it. */
export function marketLevel(market: MarketSnapshot, region: MarketRegion, offset: number): number {
  const last = indexLength(market) - 1
  if (offset <= last) return region.index[Math.max(0, offset)]
  return region.index[last] * Math.exp(growth(trendOf(market, region), (offset - last) / 12).log)
}

export interface Projection {
  /** Value at `date` ÷ value at the end of the data. */
  factor: number
  /** Last month of data the value is carried forward from. */
  from: Date
  /** Estimate at the end of the data, before carrying it forward. */
  dataPrice: number
  dataLow: number
  dataHigh: number
}

/**
 * Carries an estimate made at the end of the data forward to its valuation date: the
 * price follows the trend, the range widens with the distance. Unchanged inside the data.
 */
export function projectToDate(market: MarketSnapshot, result: EstimateResult): EstimateResult {
  const last = indexLength(market) - 1
  const months = monthOffset(market, new Date(result.valuationDate)) - last
  if (months <= 0) return { ...result, projection: null }
  const { log, sigma } = growth(trendOf(market, result.region), months / 12)
  const factor = Math.exp(log)
  return {
    ...result,
    price: result.price * factor,
    pricePerM2: result.pricePerM2 * factor,
    low: result.low * factor * Math.exp(-Z80 * sigma),
    high: result.high * factor * Math.exp(Z80 * sigma),
    projection: { factor, from: periodEnd(market), dataPrice: result.price, dataLow: result.low, dataHigh: result.high },
  }
}

export interface ForecastPoint {
  date: Date
  value: number
  low: number
  high: number
}

export interface Forecast {
  /** Last month with data; the forecast starts here. */
  start: Date
  /** Estimate at `start`. */
  startValue: number
  startLow: number
  startHigh: number
  /** Trend right after the data (annual rate). */
  rate: number
  /** Whole years of data behind `rate` (0: only the long-run rate). */
  dataYears: number
  /** Monthly points from the month after `start` to December FORECAST_LAST_YEAR. */
  points: ForecastPoint[]
}

/** Value of the property for every month from the end of the data to FORECAST_LAST_YEAR. */
export function forecast(market: MarketSnapshot, result: EstimateResult): Forecast {
  const last = indexLength(market) - 1
  const start = periodEnd(market)
  const trend = trendOf(market, result.region)
  // Estimate at the end of the data (results inside the data period are moved to its end).
  const back = result.projection
    ? { price: result.projection.dataPrice, low: result.projection.dataLow, high: result.projection.dataHigh }
    : (() => {
        const ratio = result.region.index[last] / result.region.index[monthIndex(market, new Date(result.valuationDate))]
        return { price: result.price * ratio, low: result.low * ratio, high: result.high * ratio }
      })()
  const months = (FORECAST_LAST_YEAR - start.getFullYear()) * 12 + 11 - start.getMonth()
  const points: ForecastPoint[] = []
  for (let m = 1; m <= months; m++) {
    const { log, sigma } = growth(trend, m / 12)
    const factor = Math.exp(log)
    points.push({
      date: monthDate(market, last + m),
      value: back.price * factor,
      low: back.low * factor * Math.exp(-Z80 * sigma),
      high: back.high * factor * Math.exp(Z80 * sigma),
    })
  }
  return {
    start,
    startValue: back.price,
    startLow: back.low,
    startHigh: back.high,
    rate: Math.expm1(trend.recent),
    dataYears: trend.dataYears,
    points,
  }
}

/** Forecast point for a month (the closest one inside the forecast). */
export function forecastAt(fc: Forecast, date: Date): ForecastPoint {
  const months = (date.getFullYear() - fc.start.getFullYear()) * 12 + date.getMonth() - fc.start.getMonth()
  return fc.points[Math.min(Math.max(months, 1), fc.points.length) - 1]
}

/* ---------- region list ---------- */

export interface RegionGroup {
  /** City name, or '' for regions without a postal code in their name. */
  label: string
  regions: { region: MarketRegion; label: string }[]
}

/** Regions grouped by city for a picker: "Seattle 98103" → group "Seattle", option "98103". */
export function regionGroups(market: MarketSnapshot): RegionGroup[] {
  const groups = new Map<string, RegionGroup>()
  const sorted = [...market.regions].sort((a, b) => a.name.localeCompare(b.name))
  for (const region of sorted) {
    const parts = /^(.*\S)\s+(\d{4,5})$/.exec(region.name)
    const label = parts?.[1] ?? ''
    const group = groups.get(label) ?? { label, regions: [] }
    group.regions.push({ region, label: parts?.[2] ?? region.name })
    groups.set(label, group)
  }
  return [...groups.values()]
}
