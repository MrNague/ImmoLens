import type { EstimateResult, MarketSnapshot, PropertyInput } from './contract'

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

const STORAGE_KEY = 'immolens.history.berlin.v2'

const EXAMPLE: Omit<PropertyInput, 'address'> = {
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

/** Example flat the pages open with. */
export function exampleInput(market: MarketSnapshot): PropertyInput {
  return { ...EXAMPLE, address: market.national.name }
}

/** Stored entries, or null when there is no history yet. */
export function loadHistory(): HistoryEntry[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : null
  } catch {
    return null
  }
}

/** Saves the entries; an empty history is removed from the device. */
export function saveHistory(entries: HistoryEntry[]): void {
  try {
    if (entries.length === 0) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Storage may be unavailable (private mode); history then lives in memory only.
  }
}

/** Oldest first. */
export function sortByDate(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
