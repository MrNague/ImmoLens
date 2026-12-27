import type { EstimateResult, MarketSnapshot, PropertyInput } from '../../data/contract'
import { useI18n } from '../../i18n/context'

/** How the value is computed, step by step, with its sources. */
export default function Calculation({ result, input, market }: { result: EstimateResult; input: PropertyInput; market: MarketSnapshot }) {
  const { t, f } = useI18n()
  const benchmark = market.benchmark
  const factor = new Intl.NumberFormat(t.locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  const factorRows = [
    ...(Math.abs(result.marketFactor - 1) > 0.0005 ? [{ key: 'market', label: t.estimate.marketRow, factor: result.marketFactor }] : []),
    ...(result.projection ? [{ key: 'projection', label: t.focus.projectionFactor(f.monthYear(result.projection.from)), factor: result.projection.factor }] : []),
  ]

  return (
    <section className="panel" aria-labelledby="calc-title">
      <h2 id="calc-title" className="panel__title">
        {t.estimate.calcTitle}
      </h2>
      <table className="calc-table">
        <thead>
          <tr>
            <th scope="col">{t.estimate.calcItem}</th>
            <th scope="col">{t.estimate.calcValue}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t.livingArea}</th>
            <td>{f.int(input.area)} m²</td>
          </tr>
          <tr>
            <th scope="row">{t.estimate.anchorRow(benchmark.anchorYear)}</th>
            <td>× {f.euro(result.region.pricePerM2)}</td>
          </tr>
          {factorRows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{`× ${factor.format(row.factor)}`}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t.estimate.resultRow}</th>
            <td>{f.euro(result.price)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="panel__note">
        {t.estimate.source}:{' '}
        <a href={benchmark.anchorSourceUrl}>
          {market.source.name}, {t.benchmark.anchorSource} {benchmark.anchorYear}
        </a>{' '}
        · {market.source.license}.{' '}
        {result.inflation && (
          <>
            {t.estimate.inflationSource}:{' '}
            <a href={result.inflation.sourceUrl}>{result.inflation.sourceName}</a>.
          </>
        )}
      </p>
    </section>
  )
}
