/**
 * Recorded training run on synthetic listings (python -m research.tree_model.demo).
 * Every home and price in it is invented; only the page #/ml-demo may use it.
 */
import recorded from './ml-demo.json'

export interface DemoHome {
  region: string
  type: string
  area: number
  year: number
  condition: string
  /** Listing month, "2026-05". */
  month: string
  price: number
  /** Estimate after 0, 1, 2, … trees. */
  estimates: number[]
}

/** One kind of yes-or-no question in the trees, with its most common form. */
export interface DemoQuestion {
  feature: string
  count: number
  /** Threshold, last month that answers "no", or the names that answer "yes". */
  example: number | string | string[]
}

export interface MlDemo {
  data_mode: string
  rows: number
  train_rows: number
  test_rows: number
  regions: number
  first_month: string
  last_month: string
  test_from: string
  /** Standard deviation of the random part of the (log) prices. */
  noise: number
  trees: number
  /** Mean error in percent after 0, 1, 2, … trees. */
  train_error: number[]
  test_error: number[]
  simple_error: number
  lowest_error: number
  /** Prices the finished model gives a typical flat, one per m² from min_area to max_area. */
  calculator: {
    year_built: number
    condition: string
    min_area: number
    max_area: number
    prices: Record<string, number[]>
  }
  questions: DemoQuestion[]
  homes: DemoHome[]
}

export const mlDemo: MlDemo = recorded

/** Invented price for a region and a whole number of m²; null outside the recorded range. */
export function demoPrice(region: string, area: number): number | null {
  return mlDemo.calculator.prices[region]?.[area - mlDemo.calculator.min_area] ?? null
}

export function demoMonth(month: string): Date {
  const [year, number] = month.split('-').map(Number)
  return new Date(year, number - 1, 1)
}
