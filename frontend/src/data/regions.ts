import regionsJson from './synthetic-regions.json'

/**
 * Synthetic region parameters. These are placeholder values for the demo,
 * not market statistics. They will be replaced once a public dataset is wired in.
 */
export interface Region {
  id: string
  name: string
  state: string
  /** Synthetic base price per m² at the reference date (Jan 2026). */
  pricePerM2: number
  /** Synthetic yearly growth tilt relative to the national cycle. */
  growth: number
  /** Sampling weight for the synthetic dataset. */
  weight: number
  aliases: string[]
  /** Postal-code prefixes (longest match wins). */
  plz: string[]
}

// Shared with the backend's synthetic generator (immolens_market/synthetic.py).
export const REGIONS: Region[] = regionsJson

export const FALLBACK_REGION: Region = {
  id: 'de',
  name: 'Deutschland',
  state: 'Bundesdurchschnitt',
  pricePerM2: 3600,
  growth: 0.025,
  weight: 0,
  aliases: [],
  plz: [],
}
