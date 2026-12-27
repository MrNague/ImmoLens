import type { EstimateResult } from '../../data/contract'
import { FORECAST_LAST_YEAR, forecastAt } from '../../data/market'
import type { Forecast } from '../../data/market'
import { targetDate } from '../../data/scenario'
import { useI18n } from '../../i18n/context'
import { IconChevronDown } from '../Icons'

/** Today, the next five years, then every five years up to FORECAST_LAST_YEAR. */
function milestoneYears(): number[] {
  const current = new Date().getFullYear()
  const years = new Set<number>()
  for (let i = 1; i <= 5; i++) years.add(current + i)
  for (let y = Math.ceil((current + 6) / 5) * 5; y <= FORECAST_LAST_YEAR; y += 5) years.add(y)
  return [...years].filter((y) => y <= FORECAST_LAST_YEAR).sort((a, b) => a - b)
}

export default function ScenarioTable({ result, fc }: { result: EstimateResult; fc: Forecast }) {
  const { t, f } = useI18n()
  const hasRange = result.low !== null && result.high !== null
  const ref = result.inflation?.referenceYear
  const rows = [
    { key: 'today', label: t.focus.forecast.today, value: result.price, real: result.real?.price ?? null, low: result.low, high: result.high },
    ...milestoneYears().map((year) => {
      const p = forecastAt(fc, targetDate(year))
      return { key: String(year), label: String(year), value: p.value, real: p.real?.price ?? null, low: p.low, high: p.high }
    }),
  ]
  return (
    <details className="panel disclosure">
      <summary>
        <span className="panel__title">{t.estimate.scenarioTable}</span>
        <IconChevronDown size={20} className="disclosure__chevron" />
      </summary>
      <div className="table-scroll">
        <table className="data-table data-table--compact">
          <thead>
            <tr>
              <th scope="col">{t.focus.forecast.year}</th>
              <th scope="col" className="num">
                {t.focus.forecast.value}
              </th>
              {ref && (
                <th scope="col" className="num">
                  {t.focus.forecast.real(ref)}
                </th>
              )}
              {hasRange && (
                <th scope="col" className="num">
                  {t.focus.forecast.range}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td className="num">≈ {f.price(row.value)}</td>
                {ref && <td className="num">{row.real === null ? '–' : `≈ ${f.price(row.real)}`}</td>}
                {hasRange && <td className="num">{row.low !== null && row.high !== null ? `${f.price(row.low)} – ${f.price(row.high)}` : '–'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="panel__note">{t.focus.forecast.caveat}</p>
    </details>
  )
}
