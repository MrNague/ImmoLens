/** Regional price classes for Germany (GET /v3/germany, see GERMANY.md). */
import { request } from './sources/api'

export type PriceKind = 'new' | 'detached'
/** EUR per m²: inclusive minimum, exclusive maximum; null means open. */
export type Band = [number | null, number | null]

export interface GermanyRegion {
  name: string
  state: string
  /** SVG path in the coordinates of `viewBox`. */
  path: string
  years: Record<'2023' | '2024', Record<PriceKind, Band>>
}

export interface GermanyAtlas {
  source: string
  viewBox: string
  regions: Record<string, GermanyRegion>
}

export const KINDS: PriceKind[] = ['new', 'detached']
export const YEARS = ['2024', '2023'] as const

/**
 * Percentage of Germany's area with reported (not estimated) prices in 2024
 * (figures 4-85 and 4-54), and the figure with the map of these areas.
 */
export const REPORTED: Record<PriceKind, { share: number; figure: string }> = {
  new: { share: 71, figure: '4-84' },
  detached: { share: 85, figure: '4-53' },
}

/** Reference report behind the figures. */
export const REPORT_URL = 'https://redaktion-akoga.niedersachsen.de/startseite/download/berichte/download-berichte-201849.html'

let cached: Promise<GermanyAtlas> | null = null

/** Loaded once per visit; a failed request can be repeated. */
export function loadGermany(): Promise<GermanyAtlas> {
  cached ??= request<GermanyAtlas>('/v3/germany').catch((error: unknown) => {
    cached = null
    throw error
  })
  return cached
}

/** Consumer price level against the average of `baseYear` (GET /v3/inflation). */
export interface InflationGrowth {
  baseYear: number
  assumedRate: number
  sourceUrl: string
  /** First the latest measured month, then future years at the assumed rate. */
  points: { date: Date; factor: number; observed: boolean }[]
}

interface WireInflation {
  base_year: number
  assumed_annual_rate: number
  source_url: string
  points: { month: string; factor: number; source: 'observed' | 'assumption' }[]
}

export function toInflation(wire: WireInflation): InflationGrowth {
  return {
    baseYear: wire.base_year,
    assumedRate: wire.assumed_annual_rate,
    sourceUrl: wire.source_url,
    points: wire.points.map((p) => {
      const [year, month] = p.month.split('-').map(Number)
      return { date: new Date(year, month - 1, 1), factor: p.factor, observed: p.source === 'observed' }
    }),
  }
}

let cachedInflation: Promise<InflationGrowth> | null = null

/** Loaded once per visit; a failed request can be repeated. */
export function loadInflation(): Promise<InflationGrowth> {
  cachedInflation ??= request<WireInflation>('/v3/inflation')
    .then(toInflation)
    .catch((error: unknown) => {
      cachedInflation = null
      throw error
    })
  return cachedInflation
}

/** The classes of the report in ascending order. */
export function priceClasses(atlas: GermanyAtlas, kind: PriceKind): Band[] {
  const classes = new Map<string, Band>()
  for (const region of Object.values(atlas.regions)) {
    for (const year of YEARS) {
      const band = region.years[year][kind]
      classes.set(band.join(), band)
    }
  }
  return [...classes.values()].sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))
}

export function scaleBand([low, high]: Band, area: number): Band {
  return [low === null ? null : low * area, high === null ? null : high * area]
}

/** "Köln" and "koln" are the same search; umlauts may also be typed as ae, oe, ue. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
}

function spelledOut(text: string): string {
  return plain(text.toLowerCase().replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue'))
}

/**
 * Region ids that match a search, best group only: the exact name, else names
 * that start with the text, else names that contain it.
 */
export function findRegions(atlas: GermanyAtlas, query: string): string[] {
  const text = plain(query)
  if (!text) return []
  const names = Object.entries(atlas.regions).map(([id, region]) => ({ id, names: [plain(region.name), spelledOut(region.name)] }))
  const tests = [(n: string) => n === text, (n: string) => n.startsWith(text), (n: string) => n.includes(text)]
  for (const test of tests) {
    const found = names.filter((entry) => entry.names.some(test))
    if (found.length > 0) return found.map((entry) => entry.id)
  }
  return []
}
