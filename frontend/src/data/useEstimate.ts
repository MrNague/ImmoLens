import { useEffect, useState } from 'react'
import type { EstimateResult, PropertyInput } from './contract'
import { useMarket } from './source'

/**
 * Estimate (with forecast and inflation) for an input, from the data source
 * (POST /v3/estimate in API mode). Null while loading or when the request failed;
 * the pages then show what they can from the market snapshot alone.
 */
export function useEstimate(input: PropertyInput | null): EstimateResult | null {
  const { market, source } = useMarket()
  const [state, setState] = useState<{ input: PropertyInput; result: EstimateResult } | null>(null)

  useEffect(() => {
    if (!input) return
    let current = true
    source.estimate(input, market).then(
      (result) => current && setState({ input, result }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [input, market, source])

  return state && state.input === input ? state.result : null
}
