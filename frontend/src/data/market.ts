/** Source-independent helpers over a MarketSnapshot (contract v1). */
import type { MarketRegion, MarketSnapshot, RealPrice } from './contract'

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

export function monthDate(market: MarketSnapshot, month: number): Date {
  const start = startOf(market)
  return new Date(start.year, start.month + month, 1)
}

export function periodEnd(market: MarketSnapshot): Date {
  return monthDate(market, indexLength(market) - 1)
}

/** Last year the app forecasts. */
export const FORECAST_LAST_YEAR = 2050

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
  /** All months up to and including the last data month. */
  history: ForecastPoint[]
}

/** Forecast point for a month (the closest one inside the forecast). */
export function forecastAt(fc: Forecast, date: Date): ForecastPoint {
  const months = (date.getFullYear() - fc.start.getFullYear()) * 12 + date.getMonth() - fc.start.getMonth()
  return fc.points[Math.min(Math.max(months, 1), fc.points.length) - 1]
}
