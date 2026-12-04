/**
 * Synthetic valuation model behind the 'synthetic' data source
 * (sources/synthetic.ts). The backend generator mirrors it.
 *
 * 1. A hedonic price function generates 2.000 synthetic listings (2020–2025)
 *    with multiplicative noise.
 * 2. The same function without noise serves as the reference model.
 * 3. R², MAE and RMSE are computed on a held-out 20 % test split, so every
 *    number shown in the UI is actually derived from this data.
 */
import { REGIONS } from './regions'
import type { Region } from './regions'
import type { Condition, FactorKey, PropertyInput, PropertyType } from './contract'
import { clamp, gaussian, hashString, mulberry32, quantile } from '../utils/random'

export type Features = Omit<PropertyInput, 'address'>

export const DATASET_SIZE = 2000
export const TEST_SHARE = 0.2
const NOISE_SIGMA = 0.13

/* ------------------------------------------------------------------ */
/* Market index: monthly, Jan 2020 … Dec 2026                          */
/* ------------------------------------------------------------------ */

export const INDEX_START = new Date(2020, 0, 1)
export const INDEX_MONTHS = 84
export const TRAINING_MONTHS = 72 // dataset covers 2020–2025

/** Synthetic national cycle: rise to mid-2022, correction, recovery. */
const NATIONAL_ANCHORS: [number, number][] = [
  [0, 0.84],
  [12, 0.9],
  [24, 0.98],
  [30, 1.02],
  [38, 0.96],
  [48, 0.94],
  [60, 0.97],
  [72, 1.0],
  [83, 1.05],
]

function nationalIndex(month: number): number {
  for (let i = 1; i < NATIONAL_ANCHORS.length; i++) {
    const [m1, v1] = NATIONAL_ANCHORS[i]
    if (month <= m1) {
      const [m0, v0] = NATIONAL_ANCHORS[i - 1]
      return v0 + ((v1 - v0) * (month - m0)) / (m1 - m0)
    }
  }
  return NATIONAL_ANCHORS[NATIONAL_ANCHORS.length - 1][1]
}

const indexCache = new Map<string, number[]>()

export function marketIndex(region: Region): number[] {
  const cached = indexCache.get(region.id)
  if (cached) return cached

  const rand = mulberry32(hashString(region.id))
  const values: number[] = []
  let wiggle = 0
  for (let m = 0; m < INDEX_MONTHS; m++) {
    wiggle = 0.75 * wiggle + 0.25 * gaussian(rand) * 0.012
    const tilt = Math.pow(1 + region.growth - 0.025, (m - 72) / 12)
    values.push(nationalIndex(m) * tilt * (1 + wiggle))
  }
  indexCache.set(region.id, values)
  return values
}

/* ------------------------------------------------------------------ */
/* Hedonic price function                                              */
/* ------------------------------------------------------------------ */

const CONDITION_FACTOR: Record<Condition, number> = {
  neuwertig: 1.08,
  gepflegt: 1,
  renovierung: 0.83,
}

/**
 * Multiplicative effects of each feature, relative to a reference flat
 * (85 m², built ~1990, well kept, no extras). 1.05 means +5 %.
 */
export function priceFactors(features: Features): { key: FactorKey; factor: number }[] {
  const floor =
    features.type === 'haus'
      ? 1
      : features.floor === 0
        ? 0.97
        : 1 + 0.008 * Math.min(features.floor, 8)
  return [
    { key: 'size', factor: Math.pow(features.area / 85, -0.07) },
    { key: 'type', factor: features.type === 'haus' ? 1.1 : 1 },
    { key: 'age', factor: 0.82 + 0.3 / (1 + Math.exp(-(features.yearBuilt - 1985) / 12)) },
    { key: 'condition', factor: CONDITION_FACTOR[features.condition] },
    { key: 'rooms', factor: clamp(1 + 0.02 * (features.rooms - features.area / 28), 0.92, 1.06) },
    { key: 'floor', factor: floor },
    { key: 'balcony', factor: features.balcony ? 1.03 : 1 },
    { key: 'garden', factor: features.garden ? 1.04 : 1 },
    { key: 'station', factor: 1 - 0.012 * Math.min(features.stationKm, 10) },
  ]
}

/** Price at market index 1.0 (reference date). */
export function basePrice(features: Features, region: Region): number {
  return priceFactors(features).reduce((price, f) => price * f.factor, region.pricePerM2 * features.area)
}

/* ------------------------------------------------------------------ */
/* Synthetic dataset + evaluation                                      */
/* ------------------------------------------------------------------ */

export interface Sample {
  region: Region
  features: Features
  month: number
  price: number
}

export interface Evaluation {
  r2: number
  mae: number
  rmse: number
  trainSize: number
  testSize: number
  /** Quantiles of actual / predicted on the test split (80 % interval). */
  ratioLow: number
  ratioHigh: number
}

let datasetCache: Sample[] | null = null
let evaluationCache: Evaluation | null = null

function pickRegion(rand: () => number): Region {
  const total = REGIONS.reduce((sum, r) => sum + r.weight, 0)
  let target = rand() * total
  for (const region of REGIONS) {
    target -= region.weight
    if (target <= 0) return region
  }
  return REGIONS[REGIONS.length - 1]
}

function pickCondition(rand: () => number): Condition {
  const r = rand()
  return r < 0.22 ? 'neuwertig' : r < 0.82 ? 'gepflegt' : 'renovierung'
}

export function dataset(): Sample[] {
  if (datasetCache) return datasetCache

  const rand = mulberry32(20260101)
  const samples: Sample[] = []

  for (let i = 0; i < DATASET_SIZE; i++) {
    const region = pickRegion(rand)
    const type: PropertyType = rand() < 0.72 ? 'wohnung' : 'haus'
    const area =
      type === 'wohnung'
        ? clamp(Math.round(Math.exp(4.25 + 0.33 * gaussian(rand))), 25, 220)
        : clamp(Math.round(Math.exp(4.85 + 0.25 * gaussian(rand))), 70, 320)
    const features: Features = {
      type,
      area,
      rooms: clamp(Math.round(area / 28 + 0.7 * gaussian(rand)), 1, 9),
      yearBuilt: clamp(Math.round(1985 + 25 * gaussian(rand)), 1900, 2025),
      condition: pickCondition(rand),
      floor: type === 'wohnung' ? Math.floor(rand() * 7) : 0,
      balcony: rand() < 0.65,
      garden: type === 'haus' ? rand() < 0.85 : rand() < 0.15,
      stationKm: Math.round(rand() * 80) / 10,
    }
    const month = Math.floor(rand() * TRAINING_MONTHS)
    const price =
      basePrice(features, region) *
      marketIndex(region)[month] *
      Math.exp(NOISE_SIGMA * gaussian(rand))

    samples.push({ region, features, month, price })
  }

  datasetCache = samples
  return samples
}

function predictSample(sample: Sample): number {
  return basePrice(sample.features, sample.region) * marketIndex(sample.region)[sample.month]
}

export function evaluation(): Evaluation {
  if (evaluationCache) return evaluationCache

  const data = dataset()
  const testSize = Math.round(data.length * TEST_SHARE)
  // Samples are i.i.d., so the last 20 % form an unbiased hold-out split.
  const test = data.slice(data.length - testSize)

  const actual = test.map((s) => s.price)
  const predicted = test.map(predictSample)
  const mean = actual.reduce((a, b) => a + b, 0) / actual.length

  let ssRes = 0
  let ssTot = 0
  let absErr = 0
  const ratios: number[] = []
  for (let i = 0; i < actual.length; i++) {
    const err = actual[i] - predicted[i]
    ssRes += err * err
    ssTot += (actual[i] - mean) ** 2
    absErr += Math.abs(err)
    ratios.push(actual[i] / predicted[i])
  }
  ratios.sort((a, b) => a - b)

  evaluationCache = {
    r2: 1 - ssRes / ssTot,
    mae: absErr / actual.length,
    rmse: Math.sqrt(ssRes / actual.length),
    trainSize: data.length - testSize,
    testSize,
    ratioLow: quantile(ratios, 0.1),
    ratioHigh: quantile(ratios, 0.9),
  }
  return evaluationCache
}
