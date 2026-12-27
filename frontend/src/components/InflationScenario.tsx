import { useEffect, useState } from 'react'
import { DataSourceError } from '../data/contract'
import type { DataErrorCode } from '../data/contract'
import { scaleBand } from '../data/germany'
import type { Band, InflationGrowth, PriceKind } from '../data/germany'
import { useI18n } from '../i18n/context'
import { DestatisNote } from './SourceNotes'

interface InflationScenarioProps {
  /** 2024 class of the region for the chosen floor area; null while the area is invalid. */
  band: Band | null
  kind: PriceKind
  areaLabel: string
  formatBand: (band: Band) => string
  load: () => Promise<InflationGrowth>
}

/** The 2024 class carried forward with consumer prices only. Not a forecast. */
export default function InflationScenario({ band, kind, areaLabel, formatBand, load }: InflationScenarioProps) {
  const { t, f } = useI18n()
  const g = t.germanyPage
  const [inflation, setInflation] = useState<InflationGrowth | null>(null)
  const [failure, setFailure] = useState<DataErrorCode | null>(null)

  useEffect(() => {
    let current = true
    load().then(
      (value) => current && setInflation(value),
      (error: unknown) => current && setFailure(error instanceof DataSourceError ? error.code : 'network'),
    )
    return () => {
      current = false
    }
  }, [load])

  const rate = new Intl.NumberFormat(t.locale, { style: 'percent', maximumFractionDigits: 1 })
  const [latest] = inflation?.points ?? []

  return (
    <section className="germany__scenario" aria-labelledby="scenario-title">
      <h3 id="scenario-title">{g.scenarioTitle}</h3>
      <p>{g.scenarioLead}</p>
      {failure && <p role="alert">{t.data.errors[failure]}</p>}
      {!inflation && !failure && <p role="status">{t.data.loading}</p>}
      {inflation && (
        <>
          <table className="germany__table" aria-labelledby="scenario-title">
            <thead>
              <tr>
                <th scope="col">{g.year}</th>
                <th scope="col">{band === null ? g.area : g.forArea(areaLabel)}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{g.scenarioReport(inflation.baseYear)}</th>
                <td>{band === null ? '–' : formatBand(band)}</td>
              </tr>
              {inflation.points.map((point) => (
                <tr key={point.date.getTime()}>
                  <th scope="row">{point.observed ? f.monthYear(point.date) : point.date.getFullYear()}</th>
                  <td>{band === null ? '–' : `≈ ${formatBand(toThousands(scaleBand(band, point.factor)))}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="germany__notes">
            <p>
              {g.scenarioBasis(f.monthYear(latest.date), f.percent(latest.factor - 1), rate.format(inflation.assumedRate))}
              {kind === 'new' && ` ${g.scenarioNew}`}
            </p>
            <p>{g.scenarioLimit}</p>
            <p>
              <DestatisNote url={inflation.sourceUrl} />
            </p>
          </div>
        </>
      )}
    </section>
  )
}

/** Projected euros are rounded, so they do not look measured. */
function toThousands([low, high]: Band): Band {
  const round = (value: number | null) => (value === null ? null : Math.round(value / 1000) * 1000)
  return [round(low), round(high)]
}
