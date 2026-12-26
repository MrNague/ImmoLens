/** Gives the pages the market snapshot and the data source it came from. */
import { createContext, useContext } from 'react'
import type { DataSource, MarketSnapshot } from './contract'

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
