import { describe, expect, it } from 'vitest'
import { annualPrices, totalChange } from '../../src/data/annual'
import { DataSourceError } from '../../src/data/contract'
import { toSnapshot } from '../../src/data/sources/api'
import { BERLIN_PRICES, REPORT_URL, berlinSnapshot, berlinWire } from './fixtures'

describe('toSnapshot (GET /v2/market)', () => {
  it('maps the Berlin benchmark fields', () => {
    const market = berlinSnapshot()
    expect(market.benchmark).toEqual({ anchorYear: 2025, anchorPricePerM2: 5511, anchorSourceUrl: REPORT_URL })
    expect(market.metrics).toBeNull()
    expect(market.fixedInputs).toEqual({ type: 'wohnung', condition: 'gepflegt', floor: 0, balcony: false, garden: false, stationKm: 1 })
  })

  it('rejects another contract version', () => {
    expect(() => toSnapshot({ ...berlinWire(), contract_version: 2 })).toThrow(DataSourceError)
  })
})

describe('annualPrices', () => {
  it('returns the report value of every year', () => {
    const points = annualPrices(berlinSnapshot())
    expect(points.map((p) => p.year)).toEqual([2019, 2020, 2021, 2022, 2023, 2024, 2025])
    expect(points.map((p) => Math.round(p.pricePerM2))).toEqual(BERLIN_PRICES)
    expect(points.every((p) => p.date.getMonth() === 6)).toBe(true)
  })

  it('computes the change to the previous year and since the first year', () => {
    const points = annualPrices(berlinSnapshot())
    expect(points[0].change).toBeNull()
    expect(points[2].change).toBeCloseTo(5379 / 4735 - 1, 6)
    expect(points[4].change).toBeCloseTo(-0.0574, 3)
    expect(totalChange(points)).toBeCloseTo(0.2396, 3)
  })

  it('has no total change with a single year', () => {
    expect(totalChange(annualPrices(berlinSnapshot()).slice(-1))).toBeNull()
  })
})
