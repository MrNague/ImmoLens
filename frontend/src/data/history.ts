import type { DataSource, DataSourceKind, EstimateResult, MarketSnapshot, PropertyInput } from './contract'

export interface HistoryEntry {
  id: string
  createdAt: string
  input: PropertyInput
  price: number
  pricePerM2: number
  low: number
  high: number
  regionName: string
  /** Model that produced the value (absent in entries saved before contract v1). */
  modelId?: string
}

/** One history per data source, so synthetic and real values never mix. */
function storageKey(kind: DataSourceKind): string {
  return kind === 'synthetic' ? 'immolens.history.v1' : `immolens.history.v1.${kind}`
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

export function createEntry(input: PropertyInput, result: EstimateResult, date: Date = new Date(result.valuationDate)): HistoryEntry {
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
  }
}

/** Example history so the Verlauf page is not empty on first visit. */
export function seedHistory(source: DataSource, market: MarketSnapshot): Promise<HistoryEntry[]> {
  const dates = ['2026-08-15', '2026-09-02', '2026-09-18', '2026-10-07', '2026-11-28'].map((d) => new Date(`${d}T10:00:00`))
  return Promise.all(dates.map(async (date) => createEntry(DEFAULT_INPUT, await source.estimate(DEFAULT_INPUT, market, date), date)))
}

/** Stored entries, or null when this source has no history yet. */
export function loadHistory(kind: DataSourceKind): HistoryEntry[] | null {
  try {
    const raw = localStorage.getItem(storageKey(kind))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : null
  } catch {
    return null
  }
}

export function saveHistory(kind: DataSourceKind, entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(storageKey(kind), JSON.stringify(entries))
  } catch {
    // Storage may be unavailable (private mode); history then lives in memory only.
  }
}

/** Oldest first. */
export function sortByDate(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
