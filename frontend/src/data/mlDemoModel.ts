/**
 * Runs the trees of the recorded model in the browser (export_trees in
 * research/tree_model/demo.py). The result is always an invented price.
 */
import { mlDemo } from './mlDemo'

/** A number is a leaf; a question is [feature, threshold, left, right]. */
export type TreeNode = number | number[]

export interface DemoModel {
  features: string[]
  /** Features whose threshold is a bit mask of the codes that go left. */
  categorical: number[]
  baseline: number
  smearing: number
  trees: TreeNode[][]
}

export interface DemoInput {
  region: string
  type: string
  area: number
  rooms: number
  year: number
  condition: string
  floor: number
  stationKm: number
  bathrooms: number
  balcony: boolean
  garden: boolean
  kitchen: boolean
  garage: boolean
}

/** The file is only loaded when the page opens. */
export const loadDemoModel = (): Promise<DemoModel> => import('./ml-demo-trees.json').then((file) => file.default)

/** Price for one row of numbers in the order of model.features. */
export function predict(model: DemoModel, row: number[]): number {
  let sum = model.baseline
  for (const tree of model.trees) {
    let node = tree[0]
    while (typeof node !== 'number') {
      const [feature, threshold, left, right] = node
      const value = row[feature]
      const goesLeft = model.categorical.includes(feature) ? ((threshold >> value) & 1) === 1 : value <= threshold
      node = tree[goesLeft ? left : right]
    }
    sum += node
  }
  return Math.exp(sum) * model.smearing
}

/** Invented price of a home in the most recent month of the data. */
export function demoPrice(model: DemoModel, home: DemoInput): number {
  const { regions, conditions, month } = mlDemo.calculator
  const values: Record<string, number> = {
    area_m2: home.area,
    rooms: home.rooms,
    year_built: home.year,
    condition: conditions.indexOf(home.condition),
    floor: home.floor,
    balcony: Number(home.balcony),
    garden: Number(home.garden),
    station_km: home.stationKm,
    bathrooms: home.bathrooms,
    kitchen: Number(home.kitchen),
    garage: Number(home.garage),
    is_haus: Number(home.type === 'haus'),
    month,
    region: regions.indexOf(home.region),
  }
  return predict(model, model.features.map((name) => values[name]))
}
