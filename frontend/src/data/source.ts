/**
 * The one place that decides where data comes from.
 *
 *   VITE_DATA_SOURCE=api (default)   backend /v2/* (trained bundle, synthetic or public)
 *   VITE_DATA_SOURCE=synthetic       in-browser synthetic model, no backend needed
 */
import { createContext, useContext } from 'react'
import type { DataSource, DataSourceKind, MarketSnapshot } from './contract'
import { syntheticSource } from './sources/synthetic'
import { apiSource } from './sources/api'
import { projectToDate } from './market'

export function sourceKind(value: string | undefined = import.meta.env.VITE_DATA_SOURCE): DataSourceKind {
  return value?.trim().toLowerCase() === 'synthetic' ? 'synthetic' : 'api'
}

/**
 * Both sources value a property as of the end of their data. The data only trains and
 * evaluates the model; dates after it are carried forward by the trend model.
 */
function withProjection(source: DataSource): DataSource {
  return {
    ...source,
    estimate: async (input, market, date) => projectToDate(market, await source.estimate(input, market, date)),
  }
}

export function createDataSource(kind: DataSourceKind = sourceKind()): DataSource {
  return withProjection(kind === 'api' ? apiSource : syntheticSource)
}

export interface MarketData {
  market: MarketSnapshot
  source: DataSource
}

export const MarketContext = createContext<MarketData | null>(null)

/** Market snapshot and data source; only available below the loaded App shell. */
export function useMarket(): MarketData {
  const value = useContext(MarketContext)
  if (!value) throw new Error('useMarket() used before the market snapshot was loaded')
  return value
}
