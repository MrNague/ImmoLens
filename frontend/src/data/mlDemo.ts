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
  homes: DemoHome[]
}

export const mlDemo: MlDemo = recorded

export function demoMonth(month: string): Date {
  const [year, number] = month.split('-').map(Number)
  return new Date(year, number - 1, 1)
}
