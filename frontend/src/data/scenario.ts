/** Helpers that read the scenario returned with an estimate (POST /v3/estimate). */
import type { EstimateResult } from './contract'
import { FORECAST_LAST_YEAR, forecastAt } from './market'
import type { ForecastPoint } from './market'

/** Scenario year preselected in the form and used on the Übersicht. */
export const DEFAULT_SCENARIO_YEAR = Math.min(new Date().getFullYear() + 5, FORECAST_LAST_YEAR)

/** Same month as today in the target year. */
export function targetDate(year: number): Date {
  return new Date(year, new Date().getMonth(), 1)
}

/** Point of the estimate's scenario in a given year and month (the month of the data by default). */
export function scenarioPoint(result: EstimateResult, year: number, month?: number): ForecastPoint | null {
  const fc = result.forecast
  if (fc.points.length === 0) return null
  return forecastAt(fc, new Date(year, month ?? fc.start.getMonth(), 1))
}

/**
 * The scenario as growth relative to the estimate at the end of the data, one value per
 * year from the year after `fromYear` to `toYear`. Multiplying by a price per m² gives
 * the market's scenario per m².
 */
export function scenarioGrowth(result: EstimateResult, fromYear: number, toYear: number): { year: number; factor: number }[] {
  const fc = result.forecast
  if (fc.startValue <= 0) return []
  const out: { year: number; factor: number }[] = []
  for (let year = fromYear + 1; year <= toYear; year++) {
    const point = scenarioPoint(result, year)
    if (point) out.push({ year, factor: point.value / fc.startValue })
  }
  return out
}
