/** Data source: the backend market model (GET /v2/market, POST /v3/estimate). */
import { DataSourceError } from '../contract'
import type {
  Condition,
  DataSource,
  EstimateResult,
  EstimateWarning,
  FactorKey,
  FixedInputs,
  MarketRegion,
  MarketSnapshot,
  PropertyInput,
  PropertyType,
  RealPrice,
} from '../contract'
import { findRegion } from '../market'
import type { ForecastPoint, ForecastSource } from '../market'

const BASE = import.meta.env.VITE_API_BASE ?? '/api'
const TIMEOUT_MS = 20_000
/** The first request may wake a sleeping server (free hosting plans take up to a minute). */
const FIRST_LOAD_TIMEOUT_MS = 90_000
const CONTRACT_VERSION = 1

/* Wire format (snake_case, as served by api.py) ---------------------- */

interface WireRegion {
  id: string
  name: string
  state: string
  aliases: string[]
  plz: string[]
  listings: number
  price_per_m2: number
  median_per_m2: Record<PropertyType, number | null>
  index: number[]
  observed?: number[]
}

interface WirePriceIndex {
  source: { name: string; url: string | null; license: string | null }
  observed_until: string
  long_run: { growth: number; growth_sd: number; volatility: number; from_year: number; to_year: number }
}

interface WireMarket {
  contract_version: number
  model_id: string
  data_mode: 'synthetic' | 'public'
  source: { name: string; license: string; url: string | null; price_kind: 'sale' | 'asking' }
  currency?: string
  dataset: { size: number; cities: number; period_start: string; period_end: string }
  metrics: {
    r2: number
    mae: number
    rmse: number
    ratio_low: number
    ratio_high: number
    train_size: number
    test_size: number
    split: 'chronological' | 'random'
    baseline_mae?: number
  } | null
  benchmark?: { anchor_year: number; anchor_price_per_m2: number; anchor_source_url: string }
  index_start: string
  reference_month: number
  national: WireRegion
  regions: WireRegion[]
  price_index?: WirePriceIndex
  fixed_inputs?: WireFixedInputs
}

interface WireFixedInputs {
  property_type?: PropertyType
  condition?: Condition
  floor?: number
  balcony?: number
  garden?: number
  station_km?: number
}

function toFixedInputs(wire: WireFixedInputs = {}): FixedInputs {
  const fixed: FixedInputs = {}
  if (wire.property_type !== undefined) fixed.type = wire.property_type
  if (wire.condition !== undefined) fixed.condition = wire.condition
  if (wire.floor !== undefined) fixed.floor = wire.floor
  if (wire.balcony !== undefined) fixed.balcony = Boolean(wire.balcony)
  if (wire.garden !== undefined) fixed.garden = Boolean(wire.garden)
  if (wire.station_km !== undefined) fixed.stationKm = wire.station_km
  return fixed
}

interface WireEstimate {
  price: number
  price_per_m2: number
  low: number | null
  high: number | null
  region_id: string
  region_matched: boolean
  valuation_date: string
  base_price: number
  factors: { key: FactorKey; factor: number }[]
  market_factor: number
  model_id: string
  warnings: string[]
}

interface WireForecastPoint {
  month: string
  price: number
  low: number | null
  high: number | null
  source: ForecastSource
  real?: RealPrice | null
}

interface WireEstimateWithForecast {
  currency: string
  inflation?: {
    reference_year: number
    observed_until: string
    assumed_annual_rate: number
    source_name: string
    source_url: string
  } | null
  estimate: WireEstimate & {
    real?: EstimateResult['real']
    projection: {
      factor: number
      from_month: string
      data_price: number
      data_low: number | null
      data_high: number | null
    } | null
  }
  forecast: {
    anchor: WireForecastPoint
    history: WireForecastPoint[]
    points: WireForecastPoint[]
    known_until: string
    rate: number
    rate_years: number
  }
}

function localDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function toPoint(wire: WireForecastPoint): ForecastPoint {
  return {
    date: localDay(wire.month),
    value: wire.price,
    low: wire.low,
    high: wire.high,
    projected: wire.source === 'scenario',
    source: wire.source,
    real: wire.real,
  }
}

export async function request<T>(path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout

  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, { ...init, signal })
  } catch (error) {
    if (init.signal?.aborted) throw error
    if (timeout.aborted) throw new DataSourceError('timeout', 'Request timed out')
    throw new DataSourceError('network', 'API not reachable')
  }

  if (response.status === 503) throw new DataSourceError('unavailable', 'Model not loaded')
  if (response.status === 422) throw new DataSourceError('invalid', 'Input rejected')
  if (response.status === 429) throw new DataSourceError('rate_limited', 'Too many requests')
  if (!response.ok) throw new DataSourceError('http', `HTTP ${response.status}`)
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
    throw new DataSourceError('contract', 'Unexpected response type')
  }
  return (await response.json()) as T
}

function toRegion(wire: WireRegion): MarketRegion {
  return {
    id: wire.id,
    name: wire.name,
    state: wire.state,
    aliases: wire.aliases,
    plz: wire.plz,
    listings: wire.listings,
    pricePerM2: wire.price_per_m2,
    medianPerM2: wire.median_per_m2,
    index: wire.index,
    observed: wire.observed,
  }
}

export function toSnapshot(wire: WireMarket): MarketSnapshot {
  if (wire.contract_version !== CONTRACT_VERSION) {
    throw new DataSourceError('contract', `Unsupported contract version ${wire.contract_version}`)
  }
  // The backend can still train on generated listings. Those must never look like real prices.
  if (wire.data_mode !== 'public') throw new DataSourceError('contract', 'Synthetic market data are not shown')
  const m = wire.metrics
  return {
    modelId: wire.model_id,
    source: { name: wire.source.name, license: wire.source.license, url: wire.source.url, priceKind: wire.source.price_kind },
    currency: wire.currency ?? 'EUR',
    dataset: {
      size: wire.dataset.size,
      cities: wire.dataset.cities,
      periodStart: wire.dataset.period_start,
      periodEnd: wire.dataset.period_end,
    },
    metrics: m ? {
      r2: m.r2,
      mae: m.mae,
      rmse: m.rmse,
      ratioLow: m.ratio_low,
      ratioHigh: m.ratio_high,
      trainSize: m.train_size,
      testSize: m.test_size,
      split: m.split,
      baselineMae: m.baseline_mae,
    } : null,
    benchmark: wire.benchmark && {
      anchorYear: wire.benchmark.anchor_year,
      anchorPricePerM2: wire.benchmark.anchor_price_per_m2,
      anchorSourceUrl: wire.benchmark.anchor_source_url,
    },
    indexStart: wire.index_start,
    referenceMonth: wire.reference_month,
    national: toRegion(wire.national),
    regions: wire.regions.map(toRegion),
    priceIndex: wire.price_index
      ? {
          source: wire.price_index.source,
          observedUntil: wire.price_index.observed_until,
          longRun: {
            growth: wire.price_index.long_run.growth,
            growthSd: wire.price_index.long_run.growth_sd,
            volatility: wire.price_index.long_run.volatility,
            fromYear: wire.price_index.long_run.from_year,
            toYear: wire.price_index.long_run.to_year,
          },
        }
      : null,
    fixedInputs: toFixedInputs(wire.fixed_inputs),
  }
}

function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export const apiSource: DataSource = {
  async loadMarket(signal?: AbortSignal) {
    return toSnapshot(await request<WireMarket>('/v2/market', { signal }, FIRST_LOAD_TIMEOUT_MS))
  },

  async estimate(input: PropertyInput, market: MarketSnapshot, date: Date = new Date()): Promise<EstimateResult> {
    const response = await request<WireEstimateWithForecast>('/v3/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: input.address,
        property_type: input.type,
        area_m2: input.area,
        rooms: input.rooms,
        year_built: input.yearBuilt,
        condition: input.condition,
        floor: input.floor,
        balcony: input.balcony,
        garden: input.garden,
        station_km: input.stationKm,
        valuation_date: isoDay(date),
      }),
    })
    const { estimate: wire, forecast, inflation } = response
    if (wire.model_id !== market.modelId || response.currency !== market.currency) {
      throw new DataSourceError('contract', 'The API now serves another model; reload the page')
    }
    const anchor = toPoint(forecast.anchor)
    const projection = wire.projection
    return {
      price: wire.price,
      pricePerM2: wire.price_per_m2,
      low: wire.low,
      high: wire.high,
      region: findRegion(market, wire.region_id),
      regionMatched: wire.region_matched,
      valuationDate: date.toISOString(),
      basePrice: wire.base_price,
      factors: wire.factors,
      marketFactor: wire.market_factor,
      modelId: wire.model_id,
      warnings: wire.warnings as EstimateWarning[],
      real: wire.real,
      inflation: inflation ? {
        referenceYear: inflation.reference_year,
        observedUntil: localDay(inflation.observed_until),
        assumedRate: inflation.assumed_annual_rate,
        sourceName: inflation.source_name,
        sourceUrl: inflation.source_url,
      } : undefined,
      projection: projection && {
        factor: projection.factor,
        from: localDay(projection.from_month),
        dataPrice: projection.data_price,
        dataLow: projection.data_low,
        dataHigh: projection.data_high,
      },
      forecast: {
        start: anchor.date,
        startValue: anchor.value,
        startLow: anchor.low,
        startHigh: anchor.high,
        knownUntil: localDay(forecast.known_until),
        rate: forecast.rate,
        rateYears: forecast.rate_years,
        history: [...forecast.history.map(toPoint), anchor],
        points: forecast.points.map(toPoint),
      },
    }
  },
}
