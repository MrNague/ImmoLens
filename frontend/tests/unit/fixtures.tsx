import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import type { DataSource, EstimateResult, MarketSnapshot, PropertyInput, RealPrice } from '../../src/data/contract'
import type { ForecastPoint } from '../../src/data/market'
import { MarketContext } from '../../src/data/source'
import { toEstimate, toSnapshot } from '../../src/data/sources/api'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import type { Lang } from '../../src/i18n/translations'
import recorded from './berlin-estimate.json'

/** Annual Berlin reference prices (Gutachterausschuss), as in data/public/berlin. */
export const BERLIN_PRICES = [4446, 4735, 5379, 5646, 5322, 5251, 5511]
export const SOURCE_URL = 'https://www.berlin.de/gutachterausschuss/marktinformationen/marktanalyse/artikel.175633.php'
export const REPORT_URL = 'https://www.berlin.de/gutachterausschuss/_assets/amarktinformationen/amarktanalyse/04-03-010-2500.pdf'

/** Monthly index like the backend builds it: report values in July, linear in between, 1.0 at the anchor. */
function berlinIndex(): number[] {
  const anchor = BERLIN_PRICES[BERLIN_PRICES.length - 1]
  const index: number[] = []
  for (let y = 0; y < BERLIN_PRICES.length - 1; y++) {
    for (let m = 0; m < 12; m++) {
      index.push((BERLIN_PRICES[y] + ((BERLIN_PRICES[y + 1] - BERLIN_PRICES[y]) * m) / 12) / anchor)
    }
  }
  index.push(1)
  return index
}

/** GET /v2/market as the Berlin benchmark serves it (wire format). */
export function berlinWire() {
  const region = {
    id: 'berlin',
    name: 'Berlin',
    state: 'Berlin',
    aliases: ['berlin'],
    plz: [],
    listings: 0,
    price_per_m2: 5511,
    median_per_m2: { wohnung: null, haus: null },
    index: berlinIndex(),
  }
  return {
    contract_version: 1,
    model_id: 'berlin-reports-test',
    data_mode: 'public' as const,
    source: {
      name: 'Gutachterausschuss für Grundstückswerte in Berlin',
      url: SOURCE_URL,
      license: 'Datenlizenz Deutschland – Namensnennung 2.0 / Zero 2.0',
      price_kind: 'sale' as const,
    },
    currency: 'EUR',
    dataset: { size: 7, cities: 1, period_start: '2019-07', period_end: '2025-07' },
    index_start: '2019-07',
    reference_month: 72,
    national: region,
    regions: [region],
    metrics: null,
    benchmark: { anchor_year: 2025, anchor_price_per_m2: 5511, anchor_source_url: REPORT_URL },
    fixed_inputs: { property_type: 'wohnung' as const, condition: 'gepflegt' as const, floor: 0, balcony: 0, garden: 0, station_km: 1 },
    price_index: {
      source: { name: 'Gutachterausschuss für Grundstückswerte in Berlin', url: SOURCE_URL, license: 'dl-de' },
      observed_until: '2025-07',
      long_run: { growth: 0.036, growth_sd: 0.02, volatility: 0.06, from_year: 2019, to_year: 2025 },
    },
  }
}

export function berlinSnapshot(): MarketSnapshot {
  return toSnapshot(berlinWire())
}

/**
 * A Berlin estimate valued in July 2025. berlin-estimate.json is an answer of the backend
 * (POST /v3/estimate, 100 m², 2025-07-15); its prices are proportional to the area.
 */
export function berlinResult(market: MarketSnapshot, area: number): EstimateResult {
  const answer = toEstimate(recorded as Parameters<typeof toEstimate>[0], market, new Date(2025, 6, 15))
  const scale = <T extends { real?: RealPrice | null }>(item: T): T => ({
    ...item,
    real: item.real && { ...item.real, price: (item.real.price * area) / 100 },
  })
  const { forecast } = answer
  const point = (p: ForecastPoint): ForecastPoint => ({ ...scale(p), value: (p.value * area) / 100 })
  return {
    ...scale(answer),
    price: (answer.price * area) / 100,
    basePrice: (answer.basePrice * area) / 100,
    forecast: { ...forecast, startValue: (forecast.startValue * area) / 100, history: forecast.history.map(point), points: forecast.points.map(point) },
  }
}

/** Data source that answers from memory and records the inputs it was asked for. */
export function fakeSource(market: MarketSnapshot, result: (input: PropertyInput) => EstimateResult = (input) => berlinResult(market, input.area)) {
  const calls: PropertyInput[] = []
  const source: DataSource = {
    loadMarket: async () => market,
    estimate: async (input) => {
      calls.push(input)
      return result(input)
    },
  }
  return { source, calls }
}

export function renderWithMarket(ui: ReactElement, { market = berlinSnapshot(), source = fakeSource(market).source, lang = 'de' as Lang } = {}) {
  return render(
    <I18nContext.Provider value={buildI18n(lang, () => {})}>
      <MarketContext.Provider value={{ market, source }}>{ui}</MarketContext.Provider>
    </I18nContext.Provider>,
  )
}
