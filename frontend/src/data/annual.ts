/** Yearly price level per m² read from the market snapshot (GET /v2/market). */
import type { MarketRegion, MarketSnapshot } from './contract'
import { monthDate } from './market'

export interface AnnualPoint {
  year: number
  /** Month the value belongs to (Berlin: July of the report year). */
  date: Date
  pricePerM2: number
  /** Change to the previous year; null for the first one. */
  change: number | null
}

/**
 * One value per year, counted back in steps of twelve months from the last month of the
 * index. For Berlin these are exactly the annual reference prices of the market reports:
 * the index is 1.0 at the anchor year and each report value sits in July.
 */
export function annualPrices(market: MarketSnapshot, region: MarketRegion = market.national): AnnualPoint[] {
  const offsets: number[] = []
  for (let m = region.index.length - 1; m >= 0; m -= 12) offsets.unshift(m)
  const points: AnnualPoint[] = []
  for (const offset of offsets) {
    const date = monthDate(market, offset)
    const pricePerM2 = region.pricePerM2 * region.index[offset]
    const previous = points[points.length - 1]
    points.push({ year: date.getFullYear(), date, pricePerM2, change: previous ? pricePerM2 / previous.pricePerM2 - 1 : null })
  }
  return points
}

/** Change from the first to the last annual value; null with fewer than two years. */
export function totalChange(points: AnnualPoint[]): number | null {
  if (points.length < 2) return null
  return points[points.length - 1].pricePerM2 / points[0].pricePerM2 - 1
}
