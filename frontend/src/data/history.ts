import type { DataSource, DataSourceKind, EstimateResult, MarketRegion, MarketSnapshot, PropertyInput } from './contract'

export interface HistoryEntry {
  id: string
  createdAt: string
  input: PropertyInput
  price: number
  pricePerM2: number
  low: number | null
  high: number | null
  regionName: string
  /** Model that produced the value (absent in entries saved before contract v1). */
  modelId?: string
  /** Scenario year chosen in the form (absent in older entries). */
  targetYear?: number
}

/** One history per data source, so synthetic and real values never mix. */
function storageKey(kind: DataSourceKind, market: MarketSnapshot): string {
  if (market.benchmark) return 'immolens.history.berlin.v2'
  // v2: values are carried forward to their valuation date (entries no longer sit in the data period).
  return kind === 'synthetic' ? 'immolens.history.v1' : `immolens.history.v2.${kind}`
}

export const DEFAULT_INPUT: PropertyInput = {
  address: 'Lauterer Straße 45, 67657 Kaiserslautern',
  type: 'wohnung',
  area: 85,
  rooms: 3,
  yearBuilt: 2015,
  condition: 'gepflegt',
  floor: 2,
  balcony: true,
  garden: false,
  stationKm: 1.2,
}

export function createEntry(
  input: PropertyInput,
  result: EstimateResult,
  date: Date = new Date(result.valuationDate),
  targetYear?: number,
): HistoryEntry {
  return {
    id: `${date.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: date.toISOString(),
    input,
    price: result.price,
    pricePerM2: result.pricePerM2,
    low: result.low,
    high: result.high,
    regionName: result.region.name,
    modelId: result.modelId,
    ...(targetYear === undefined ? {} : { targetYear }),
  }
}

/**
 * Example property for a market. Synthetic data keeps the German default; a trained
 * market gets a property in its largest region, of a type it actually has listings for.
 */
export function exampleInput(market: MarketSnapshot): PropertyInput {
  if (market.dataMode === 'synthetic') return DEFAULT_INPUT
  const region = market.regions.reduce<MarketRegion>((a, b) => (b.listings > a.listings ? b : a), market.regions[0] ?? market.national)
  const hasFlats = market.benchmark || market.national.medianPerM2.wohnung != null
  if (hasFlats) return { ...DEFAULT_INPUT, address: region.name }
  return {
    address: region.name,
    type: 'haus',
    area: 160,
    rooms: 4,
    yearBuilt: 1990,
    condition: 'gepflegt',
    floor: 0,
    balcony: false,
    garden: true,
    stationKm: 1.0,
  }
}

/** Example valuation dates over the last months; values after the data are carried forward. */
function seedDates(): Date[] {
  const now = new Date()
  return [10, 8, 6, 3, 0].map((back, i) =>
    back === 0 ? now : new Date(now.getFullYear(), now.getMonth() - back, Math.min(28, 2 + i * 5), 10),
  )
}

/** Example history so the Verlauf page is not empty on first visit. */
export function seedHistory(source: DataSource, market: MarketSnapshot): Promise<HistoryEntry[]> {
  const input = exampleInput(market)
  return Promise.all(seedDates().map(async (date) => createEntry(input, await source.estimate(input, market, date), date)))
}

/** Stored entries, or null when this source has no history yet. */
export function loadHistory(kind: DataSourceKind, market: MarketSnapshot): HistoryEntry[] | null {
  try {
    const raw = localStorage.getItem(storageKey(kind, market))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : null
  } catch {
    return null
  }
}

export function saveHistory(kind: DataSourceKind, market: MarketSnapshot, entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(storageKey(kind, market), JSON.stringify(entries))
  } catch {
    // Storage may be unavailable (private mode); history then lives in memory only.
  }
}

/** Oldest first. */
export function sortByDate(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
