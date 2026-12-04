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
