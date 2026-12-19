/**
 * Data contract v1, shared with the backend (immolens_market, /api/v2/*).
 *
 * Every page reads market data through a MarketSnapshot and gets estimates
 * through a DataSource. Whether the numbers come from the in-browser
 * synthetic model or from the API (trained on a public dataset) is decided
 * once in source.ts via VITE_DATA_SOURCE.
 */

import type { Forecast } from './market'

export type PropertyType = 'wohnung' | 'haus'
export type Condition = 'neuwertig' | 'gepflegt' | 'renovierung'

export interface PropertyInput {
  address: string
  type: PropertyType
  area: number
  rooms: number
  yearBuilt: number
  condition: Condition
  floor: number
  balcony: boolean
  garden: boolean
  stationKm: number
}

export type DataMode = 'synthetic' | 'public'

export interface MarketRegion {
  id: string
  name: string
  state: string
  aliases: string[]
  /** Postal-code prefixes (longest match wins). */
  plz: string[]
  listings: number
  /** Reference flat (85 m², ~1990, well kept, no extras) at the reference month. */
  pricePerM2: number
  /** Median observed price per m² by type, adjusted to the reference month. */
  medianPerM2: Record<PropertyType, number | null>
  /** Monthly price index from indexStart; ≈ 1.0 at the reference month. */
  index: number[]
  /**
   * Observed price level after the data (house price index), relative to the last
   * month of `index` (1.0), from the month after it to priceIndex.observedUntil.
   */
  observed?: number[]
}

export interface PriceIndexInfo {
  source: { name: string; url: string | null; license: string | null }
  /** 'YYYY-MM' of the last observed month. */
  observedUntil: string
  /** Growth measured over many years of the index, used beyond the observed period. */
  longRun: { growth: number; growthSd: number; volatility: number; fromYear: number; toYear: number }
}

export interface MarketMetrics {
  r2: number
  mae: number
  rmse: number
  /** 10th / 90th percentile of actual ÷ predicted on the test split. */
  ratioLow: number
  ratioHigh: number
  trainSize: number
  testSize: number
  split: 'chronological' | 'random'
  /** MAE of a naive regional price/m² baseline, when available. */
  baselineMae?: number
}

/**
 * Inputs that never vary in the training data. The model cannot learn their
 * effect, so estimates use the one value it has seen and the form hides them.
 */
export type FixedInputs = Partial<Pick<PropertyInput, 'type' | 'condition' | 'floor' | 'balcony' | 'garden' | 'stationKm'>>
export type FixedField = Exclude<keyof FixedInputs, 'type'>

export interface MarketSnapshot {
  modelId: string
  dataMode: DataMode
  source: { name: string; license: string; url: string | null; priceKind: 'sale' | 'asking' }
  currency: string
  dataset: { size: number; cities: number; periodStart: string; periodEnd: string }
  metrics: MarketMetrics | null
  benchmark?: { anchorYear: number; anchorPricePerM2: number; anchorSourceUrl: string }
  /** 'YYYY-MM' of index[0]. */
  indexStart: string
  referenceMonth: number
  /** Whole-market fallback when an address is not recognised. */
  national: MarketRegion
  regions: MarketRegion[]
  /** House price index after the data, when the bundle has one. */
  priceIndex?: PriceIndexInfo | null
  fixedInputs?: FixedInputs
}

export type FactorKey = 'size' | 'type' | 'age' | 'condition' | 'rooms' | 'floor' | 'balcony' | 'garden' | 'station'

export type EstimateWarning =
  | 'SYNTHETIC_DATA'
  | 'REGION_NOT_RECOGNIZED'
  | 'OUTSIDE_TRAINING_RANGE'
  | 'VALUATION_AFTER_DATA_PERIOD'

export interface InflationInfo {
  referenceYear: number
  observedUntil: Date
  assumedRate: number
  sourceName: string
  sourceUrl: string
}

export interface RealPrice {
  price: number
  low: number | null
  high: number | null
  source: 'observed' | 'assumption'
}

export interface EstimateResult {
  price: number
  pricePerM2: number
  low: number | null
  high: number | null
  region: MarketRegion
  regionMatched: boolean
  valuationDate: string
  /** price = basePrice × Π factors × marketFactor (× projection.factor when projected) */
  basePrice: number
  factors: { key: FactorKey; factor: number }[]
  marketFactor: number
  modelId: string
  warnings: EstimateWarning[]
  forecast?: Forecast
  real?: (RealPrice & { price_per_m2: number }) | null
  inflation?: InflationInfo
  /** Set when the valuation date lies after the data and the value was carried forward. */
  projection?: {
    factor: number
    from: Date
    dataPrice: number
    dataLow: number | null
    dataHigh: number | null
  } | null
}

export type DataSourceKind = 'synthetic' | 'api'

export interface DataSource {
  kind: DataSourceKind
  loadMarket(signal?: AbortSignal): Promise<MarketSnapshot>
  estimate(input: PropertyInput, market: MarketSnapshot, date?: Date): Promise<EstimateResult>
}

export type DataErrorCode = 'network' | 'timeout' | 'unavailable' | 'invalid' | 'rate_limited' | 'contract' | 'http'

export class DataSourceError extends Error {
  readonly code: DataErrorCode

  constructor(code: DataErrorCode, message: string) {
    super(message)
    this.name = 'DataSourceError'
    this.code = code
  }
}
