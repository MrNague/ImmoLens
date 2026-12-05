/** Source-independent helpers over a MarketSnapshot (contract v1). */
import type { EstimateWarning, MarketRegion, MarketSnapshot, PropertyInput } from './contract'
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
function monthOffset(market: MarketSnapshot, date: Date): number {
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
}

/** Value of a property over the index period, anchored on its price at `date`. */
export function valueSeries(market: MarketSnapshot, region: MarketRegion, price: number, date: Date): SeriesPoint[] {
  const now = monthIndex(market, date)
  const points: SeriesPoint[] = []
  for (let m = 0; m <= now; m++) {
    points.push({ date: monthDate(market, m), value: (price * region.index[m]) / region.index[now] })
  }
  return points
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
  return perM2 * input.area * region.index[monthIndex(market, date)]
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

/* ---------- forecast ---------- */

/** Each further year keeps this share of the trend (the trend fades instead of compounding forever). */
export const FORECAST_DAMPING = 0.85
/** Annual price volatility assumed on top of the trend uncertainty. */
const FORECAST_VOLATILITY = 0.05
/** Regions with this many listings get half their own trend, half the national one. */
const FORECAST_SHRINK = 300
/** 10 % / 90 % quantile of a normal distribution, matching the 10–90 % price range. */
const Z80 = 1.2816
export const FORECAST_MAX_YEARS = 5

export interface ForecastPoint {
  date: Date
  value: number
  low: number
  high: number
}

export interface Forecast {
  /** Last month with data; the forecast starts here. */
  start: Date
  /** Value of the property at `start`. */
  startValue: number
  /** Trend at the start (annual rate, after blending with the national trend). */
  rate: number
  /** Whole years of data the trend is measured over. */
  dataYears: number
  /** Monthly points, month 1 … FORECAST_MAX_YEARS × 12. */
  points: ForecastPoint[]
  /** One point per whole year ahead (index 0 = +1 year). */
  years: ForecastPoint[]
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

/**
 * Value of the property for the coming years.
 *
 * Trend: the region's compound annual growth over the data period (year-over-year, so
 * seasonal swings cancel out), blended with the national trend by listing count, then
 * damped by FORECAST_DAMPING per year. Range: the model's 10–90 % range, widened each
 * year by market volatility and by how far regional trends spread. Null with less than
 * a year of data.
 */
export function forecast(
  market: MarketSnapshot,
  region: MarketRegion,
  estimate: { price: number; low: number; high: number },
  valuationDate: Date,
): Forecast | null {
  const end = periodEnd(market)
  const own = regionalGrowth(market, region, end)
  const national = regionalGrowth(market, market.national, end)
  if (!own || !national) return null

  const last = indexLength(market) - 1
  const startValue = (estimate.price * region.index[last]) / region.index[monthIndex(market, valuationDate)]
  const weight = region === market.national ? 1 : region.listings / (region.listings + FORECAST_SHRINK)
  const logRate = weight * Math.log1p(own.rate) + (1 - weight) * Math.log1p(national.rate)
  const decay = -Math.log(FORECAST_DAMPING)
  const spread = spreadOf(market, end) * Math.sqrt(1 - weight)
  const lowRatio = estimate.low / estimate.price
  const highRatio = estimate.high / estimate.price

  const points: ForecastPoint[] = []
  for (let m = 1; m <= FORECAST_MAX_YEARS * 12; m++) {
    const t = m / 12
    const value = startValue * Math.exp((logRate * (1 - Math.exp(-decay * t))) / decay)
    const sigma = Math.sqrt(t * FORECAST_VOLATILITY ** 2 + (t * spread) ** 2)
    points.push({
      date: monthDate(market, last + m),
      value,
      low: value * lowRatio * Math.exp(-Z80 * sigma),
      high: value * highRatio * Math.exp(Z80 * sigma),
    })
  }

  return {
    start: end,
    startValue,
    rate: Math.expm1(logRate),
    dataYears: own.years,
    points,
    years: points.filter((_, i) => (i + 1) % 12 === 0),
  }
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
