/** Source-independent helpers over a MarketSnapshot (contract v1). */
import type { EstimateResult, EstimateWarning, MarketRegion, MarketSnapshot, PropertyInput, RealPrice } from './contract'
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
  /** After the data and the observed index: from the trend model, not observed. */
  projected: boolean
}

/**
 * Value of a property month by month up to `date`, anchored on its price at `date`.
 * Months after the data period follow the trend model (see `marketLevel`).
 */
export function valueSeries(market: MarketSnapshot, region: MarketRegion, price: number, date: Date): SeriesPoint[] {
  const now = Math.max(0, monthOffset(market, date))
  const last = knownLast(market)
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

/* ---------- after the data: observed index, then trend model to 2050 ---------- */

/**
 * The sales data only trains and evaluates the model. After its last month the value
 * follows, in this order:
 *
 * 1. the observed house price index of the region (`region.observed`), when the bundle
 *    has one, up to `priceIndex.observedUntil`;
 * 2. the trend model, up to FORECAST_LAST_YEAR:
 *
 *      growth(t) = longRun + (recent − longRun) · DAMPING^t     (t in years after the known period)
 *
 *    `recent` is the region's compound annual growth over the last (up to) five known
 *    years, blended with the whole market's; it fades towards `longRun`, which is
 *    measured from the price index (or LONG_RUN_GROWTH without one).
 */
export const FORECAST_DAMPING = 0.85
/** Long-run annual growth when no price index measures it. */
export const LONG_RUN_GROWTH = 0.03
/** Without a price index: uncertainty of the long-run rate and annual volatility. */
const DEFAULT_LONG_RUN_SD = 0.01
const DEFAULT_VOLATILITY = 0.05
/** How far one property can drift from its region's price index (log, one standard deviation). */
const OBSERVED_SD = 0.04
/** Regions with this many listings get half their own trend, half the market's (no index). */
const SHRINK = 300
/** Weight of a region's own trend when it has its own price index. */
const INDEXED_WEIGHT = 0.8
/** 10 % / 90 % quantile of a normal distribution, matching the 10–90 % price range. */
const Z80 = 1.2816
/** Last year the app forecasts. */
export const FORECAST_LAST_YEAR = 2050

export interface LongRun {
  growth: number
  growthSd: number
  volatility: number
  /** Years the growth was measured over; null when it is the built-in assumption. */
  measured: { fromYear: number; toYear: number } | null
}

export function longRun(market: MarketSnapshot): LongRun {
  const index = market.priceIndex
  if (!index) return { growth: LONG_RUN_GROWTH, growthSd: DEFAULT_LONG_RUN_SD, volatility: DEFAULT_VOLATILITY, measured: null }
  const { growth, growthSd, volatility, fromYear, toYear } = index.longRun
  return { growth, growthSd, volatility, measured: { fromYear, toYear } }
}

function observedOf(market: MarketSnapshot, region: MarketRegion): number[] {
  return region.observed ?? market.national.observed ?? []
}

/** Offset of the last month whose price level is known (data, then observed index). */
function knownLast(market: MarketSnapshot): number {
  return indexLength(market) - 1 + (market.national.observed?.length ?? 0)
}

/** Last month with a known price level: end of the data or of the observed index. */
export function knownEnd(market: MarketSnapshot): Date {
  return monthDate(market, knownLast(market))
}

/** Price level at a known month (inside the data or the observed index). */
function knownLevel(market: MarketSnapshot, region: MarketRegion, offset: number): number {
  const last = indexLength(market) - 1
  if (offset <= last) return region.index[Math.max(0, offset)]
  const observed = observedOf(market, region)
  return region.index[last] * observed[Math.min(offset - last, observed.length) - 1]
}

interface Trend {
  /** Log growth per year right after the known period. */
  recent: number
  /** Uncertainty of `recent` (log, per year). */
  spread: number
  /** Whole years the recent trend is measured over (0: none, long-run only). */
  years: number
}

/** Compound annual log growth over the last (up to) five known years. */
function knownGrowth(market: MarketSnapshot, region: MarketRegion): { log: number; years: number } | null {
  const end = knownLast(market)
  const years = Math.min(5, Math.floor(end / 12))
  if (years < 1) return null
  return { log: Math.log(knownLevel(market, region, end) / knownLevel(market, region, end - years * 12)) / years, years }
}

/** Spread of the regional trends, used as the uncertainty of one region's trend. */
const trendSpread = new WeakMap<MarketSnapshot, number>()
function spreadOf(market: MarketSnapshot): number {
  const cached = trendSpread.get(market)
  if (cached !== undefined) return cached
  const rates = market.regions.map((r) => knownGrowth(market, r)).filter((g) => g !== null).map((g) => g.log)
  const mean = rates.reduce((a, b) => a + b, 0) / Math.max(1, rates.length)
  const sd = rates.length > 1 ? Math.sqrt(rates.reduce((a, b) => a + (b - mean) ** 2, 0) / (rates.length - 1)) : 0.03
  trendSpread.set(market, sd)
  return sd
}

const trends = new WeakMap<MarketRegion, Trend>()
function trendOf(market: MarketSnapshot, region: MarketRegion): Trend {
  const cached = trends.get(region)
  if (cached) return cached
  const own = knownGrowth(market, region)
  const whole = knownGrowth(market, market.national)
  let trend: Trend
  if (!own || !whole) {
    trend = { recent: Math.log1p(longRun(market).growth), spread: 0.03, years: 0 }
  } else {
    const weight =
      region === market.national ? 1 : region.observed ? INDEXED_WEIGHT : region.listings / (region.listings + SHRINK)
    trend = {
      recent: weight * own.log + (1 - weight) * whole.log,
      spread: spreadOf(market) * Math.sqrt(1 - weight),
      years: own.years,
    }
  }
  trends.set(region, trend)
  return trend
}

const DECAY = -Math.log(FORECAST_DAMPING)

/** Log growth and its uncertainty `t` years after the known period. */
function growth(market: MarketSnapshot, trend: Trend, t: number): { log: number; sigma: number } {
  const lr = longRun(market)
  const target = Math.log1p(lr.growth)
  const faded = (1 - Math.exp(-DECAY * t)) / DECAY
  return {
    log: target * t + (trend.recent - target) * faded,
    sigma: Math.sqrt(t * lr.volatility ** 2 + (trend.spread * faded) ** 2 + (lr.growthSd * t) ** 2),
  }
}

/** Price level of a region at a month offset: data, observed index, then the trend model. */
export function marketLevel(market: MarketSnapshot, region: MarketRegion, offset: number): number {
  const known = knownLast(market)
  if (offset <= known) return knownLevel(market, region, offset)
  return knownLevel(market, region, known) * Math.exp(growth(market, trendOf(market, region), (offset - known) / 12).log)
}

/** Uncertainty (log, one standard deviation) added after the data at a month offset. */
function sigmaAt(market: MarketSnapshot, region: MarketRegion, offset: number): number {
  const last = indexLength(market) - 1
  if (offset <= last) return 0
  const indexed = observedOf(market, region).length > 0 ? OBSERVED_SD : 0
  const known = knownLast(market)
  if (offset <= known) return indexed
  const { sigma } = growth(market, trendOf(market, region), (offset - known) / 12)
  return Math.sqrt(indexed ** 2 + sigma ** 2)
}

export interface Projection {
  /** Value at `date` ÷ value at the end of the data. */
  factor: number
  /** Last month of data the value is carried forward from. */
  from: Date
  /** Estimate at the end of the data, before carrying it forward. */
  dataPrice: number
  dataLow: number | null
  dataHigh: number | null
}

/**
 * Carries an estimate made at the end of the data forward to its valuation date: the
 * price follows the observed index and then the trend, the range widens with the
 * distance. Unchanged inside the data.
 */
export function projectToDate(market: MarketSnapshot, result: EstimateResult): EstimateResult {
  const last = indexLength(market) - 1
  const offset = monthOffset(market, new Date(result.valuationDate))
  if (offset <= last) return { ...result, projection: null }
  const factor = marketLevel(market, result.region, offset) / result.region.index[last]
  const sigma = sigmaAt(market, result.region, offset)
  return {
    ...result,
    price: result.price * factor,
    pricePerM2: result.pricePerM2 * factor,
    low: result.low === null ? null : result.low * factor * Math.exp(-Z80 * sigma),
    high: result.high === null ? null : result.high * factor * Math.exp(Z80 * sigma),
    projection: { factor, from: periodEnd(market), dataPrice: result.price, dataLow: result.low, dataHigh: result.high },
  }
}

export type ForecastSource = 'market_data' | 'observed_index' | 'interpolated_index' | 'scenario'

export interface ForecastPoint {
  date: Date
  value: number
  low: number | null
  high: number | null
  /** After the observed index: from the trend model. */
  projected: boolean
  source?: ForecastSource
  real?: RealPrice | null
}

export interface Forecast {
  /** Last month of sales data. */
  start: Date
  /** Estimate at `start`. */
  startValue: number
  startLow: number | null
  startHigh: number | null
  /** Last month with a known price level (end of the observed index, or `start`). */
  knownUntil: Date
  /** Trend right after the known period (annual rate). */
  rate: number
  /** Whole years behind `rate` (0: only the long-run rate). */
  rateYears: number
  /** Monthly points from the month after `start` to December FORECAST_LAST_YEAR. */
  points: ForecastPoint[]
  /** All months up to and including the last data month, when supplied by the API. */
  history?: ForecastPoint[]
}

/** Value of the property for every month from the end of the data to FORECAST_LAST_YEAR. */
export function forecast(market: MarketSnapshot, result: EstimateResult): Forecast {
  const last = indexLength(market) - 1
  const known = knownLast(market)
  const start = periodEnd(market)
  const region = result.region
  const trend = trendOf(market, region)
  // Estimate at the end of the data (results inside the data period are moved to its end).
  const back = result.projection
    ? { price: result.projection.dataPrice, low: result.projection.dataLow, high: result.projection.dataHigh }
    : (() => {
        const ratio = region.index[last] / region.index[monthIndex(market, new Date(result.valuationDate))]
        return { price: result.price * ratio, low: result.low === null ? null : result.low * ratio, high: result.high === null ? null : result.high * ratio }
      })()
  const months = (FORECAST_LAST_YEAR - start.getFullYear()) * 12 + 11 - start.getMonth()
  const points: ForecastPoint[] = []
  for (let m = 1; m <= months; m++) {
    const offset = last + m
    const factor = marketLevel(market, region, offset) / region.index[last]
    const sigma = sigmaAt(market, region, offset)
    points.push({
      date: monthDate(market, offset),
      value: back.price * factor,
      low: back.low === null ? null : back.low * factor * Math.exp(-Z80 * sigma),
      high: back.high === null ? null : back.high * factor * Math.exp(Z80 * sigma),
      projected: offset > known,
    })
  }
  return {
    start,
    startValue: back.price,
    startLow: back.low,
    startHigh: back.high,
    knownUntil: monthDate(market, known),
    rate: Math.expm1(trend.recent),
    rateYears: trend.years,
    points,
  }
}

/** Monthly values shown up to the estimate's month. */
export function estimateSeries(market: MarketSnapshot, result: EstimateResult): SeriesPoint[] {
  const date = new Date(result.valuationDate)
  const forecast = result.forecast
  if (!forecast?.history) return valueSeries(market, result.region, result.price, date)
  const last = monthOffset(market, date) + 1
  if (last <= forecast.history.length) return forecast.history.slice(0, last)
  return [...forecast.history, ...forecast.points.slice(0, last - forecast.history.length)]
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
