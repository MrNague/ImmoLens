import { describe, expect, it } from 'vitest'
import { annualPrices, totalChange } from '../../src/data/annual'
import { DataSourceError } from '../../src/data/contract'
import { apiSource, toSnapshot } from '../../src/data/sources/api'
import { BERLIN_PRICES, REPORT_URL, berlinSnapshot, berlinWire } from './fixtures'

describe('toSnapshot (GET /v2/market)', () => {
  it('maps the Berlin benchmark fields', () => {
    const market = berlinSnapshot()
    expect(market.benchmark).toEqual({ anchorYear: 2025, anchorPricePerM2: 5511, anchorSourceUrl: REPORT_URL })
    expect(market.fixedInputs).toEqual({ type: 'wohnung', condition: 'gepflegt', floor: 0, balcony: false, garden: false, stationKm: 1 })
  })

  it('rejects another contract version', () => {
    expect(() => toSnapshot({ ...berlinWire(), contract_version: 2 })).toThrow(DataSourceError)
  })

  it('rejects generated data, so they never look like real prices', () => {
    expect(() => toSnapshot({ ...berlinWire(), data_mode: 'synthetic' })).toThrow(DataSourceError)
  })

  it('rejects a market without a reference price', () => {
    expect(() => toSnapshot({ ...berlinWire(), benchmark: undefined })).toThrow(DataSourceError)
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

describe('apiSource errors', () => {
  it('reports HTTP 429 as rate_limited', async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: 'Too many requests, please slow down' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '30' },
      })) as typeof fetch
    try {
      await expect(apiSource.loadMarket()).rejects.toMatchObject({ code: 'rate_limited' })
    } finally {
      globalThis.fetch = original
    }
  })
})
