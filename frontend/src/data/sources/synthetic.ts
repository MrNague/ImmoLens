/** 'synthetic' data source: the in-browser model, exposed through contract v1. */
import { DATASET_SIZE, INDEX_START, TRAINING_MONTHS, basePrice, dataset, evaluation, marketIndex, priceFactors } from '../model'
import { FALLBACK_REGION, REGIONS } from '../regions'
import type { Region } from '../regions'
import type { DataSource, MarketRegion, MarketSnapshot, PropertyInput, PropertyType } from '../contract'
import { deriveWarnings, matchRegion, monthIndex } from '../market'
import { median } from '../../utils/random'

const REFERENCE_MONTH = 72 // Jan 2026: synthetic base prices are quoted at this month

function medianPerM2(region: Region | null): Record<PropertyType, number | null> {
  const samples = dataset().filter((s) => region === null || s.region.id === region.id)
  const perType = (type: PropertyType) => {
    const values = samples
      .filter((s) => s.features.type === type)
      .map((s) => s.price / s.features.area / marketIndex(s.region)[s.month])
    return values.length >= 5 ? median(values) : null
  }
  return { wohnung: perType('wohnung'), haus: perType('haus') }
}

function toMarketRegion(region: Region, national: boolean): MarketRegion {
  return {
    id: region.id,
    name: region.name,
    state: region.state,
    aliases: region.aliases,
    plz: region.plz,
    listings: national ? DATASET_SIZE : dataset().filter((s) => s.region.id === region.id).length,
    pricePerM2: region.pricePerM2,
    medianPerM2: medianPerM2(national ? null : region),
    index: marketIndex(region),
  }
}

let snapshot: MarketSnapshot | null = null

function buildSnapshot(): MarketSnapshot {
  if (snapshot) return snapshot
  const metrics = evaluation()
  const end = new Date(INDEX_START.getFullYear(), INDEX_START.getMonth() + TRAINING_MONTHS - 1, 1)
  snapshot = {
    modelId: 'synthetic-browser-v1',
    dataMode: 'synthetic',
    source: { name: 'ImmoLens synthetic generator', license: 'Synthetic – no real market data', url: null, priceKind: 'asking' },
    currency: 'EUR',
    dataset: {
      size: DATASET_SIZE,
      cities: REGIONS.length,
      periodStart: '2020-01',
      periodEnd: `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}`,
    },
    metrics: { ...metrics, split: 'random' },
    indexStart: '2020-01',
    referenceMonth: REFERENCE_MONTH,
    national: toMarketRegion(FALLBACK_REGION, true),
    regions: REGIONS.map((r) => toMarketRegion(r, false)),
  }
  return snapshot
}

function syntheticRegion(id: string): Region {
  return REGIONS.find((r) => r.id === id) ?? FALLBACK_REGION
}

export const syntheticSource: DataSource = {
  kind: 'synthetic',

  loadMarket: () => Promise.resolve(buildSnapshot()),

  estimate(input: PropertyInput, market: MarketSnapshot, date: Date = new Date()) {
    const metrics = market.metrics
    if (!metrics) throw new Error('Synthetic estimation requires evaluation metrics')
    const { region, matched } = matchRegion(market, input.address)
    const marketFactor = region.index[monthIndex(market, date)]
    const base = basePrice(input, syntheticRegion(region.id))
    const price = base * marketFactor
    return Promise.resolve({
      price,
      pricePerM2: price / input.area,
      low: price * metrics.ratioLow,
      high: price * metrics.ratioHigh,
      region,
      regionMatched: matched,
      valuationDate: date.toISOString(),
      basePrice: region.pricePerM2 * input.area,
      factors: priceFactors(input),
      marketFactor,
      modelId: market.modelId,
      warnings: deriveWarnings(market, matched, date),
    })
  },
}
