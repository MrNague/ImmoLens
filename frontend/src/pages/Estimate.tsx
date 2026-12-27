import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import PhotoHero from '../components/PhotoHero'
import { ContourBackdrop } from '../components/ContourField'
import Results from '../components/estimate/Results'
import { Field, Select } from '../components/FormFields'
import { IconArrowRight } from '../components/Icons'
import type { DataErrorCode, EstimateResult, PropertyInput } from '../data/contract'
import { DataSourceError } from '../data/contract'
import { FORECAST_LAST_YEAR } from '../data/market'
import { PHOTOS } from '../data/photos'
import { DEFAULT_SCENARIO_YEAR } from '../data/scenario'
import { useMarket } from '../data/source'
import { useI18n } from '../i18n/context'

const CURRENT_YEAR = new Date().getFullYear()

/** Living area in m², or null when it is not a number between 15 and 500. */
function parseArea(value: string): number | null {
  const area = Number(value.trim().replace(',', '.'))
  return Number.isFinite(area) && area >= 15 && area <= 500 ? area : null
}

interface EstimateProps {
  initialInput: PropertyInput
  onEstimate: (input: PropertyInput, result: EstimateResult, targetYear: number) => void
}

export default function Estimate({ initialInput, onEstimate }: EstimateProps) {
  const { t } = useI18n()
  const { market, source } = useMarket()
  const benchmark = market.benchmark
  const [area, setArea] = useState(() => String(initialInput.area).replace('.', ','))
  const [targetYear, setTargetYear] = useState(DEFAULT_SCENARIO_YEAR)
  const yearOptions = Object.fromEntries(
    Array.from({ length: Math.max(1, FORECAST_LAST_YEAR - CURRENT_YEAR) }, (_, i) => {
      const year = String(CURRENT_YEAR + i + 1)
      return [year, year]
    }),
  )
  const [areaInvalid, setAreaInvalid] = useState(false)
  const [input, setInput] = useState<PropertyInput>(initialInput)
  const [result, setResult] = useState<EstimateResult | null>(null)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<DataErrorCode | null>(null)
  const [saved, setSaved] = useState(false)

  // Value of the property the page opened with (not saved to the history).
  useEffect(() => {
    let current = true
    source.estimate(initialInput, market).then(
      (value) => current && setResult(value),
      (error: unknown) => current && setFailure(error instanceof DataSourceError ? error.code : 'network'),
    )
    return () => {
      current = false
    }
  }, [source, market, initialInput])

  function changeArea(value: string) {
    setArea(value)
    setAreaInvalid(false)
    setSaved(false)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsedArea = parseArea(area)
    setAreaInvalid(parsedArea === null)
    if (parsedArea === null) {
      document.getElementById('area')?.focus()
      return
    }
    if (pending) return
    // The API contract asks for more than the area; Berlin has one fixed value for the rest.
    const parsed: PropertyInput = { ...initialInput, ...market.fixedInputs, address: market.national.name, area: parsedArea }
    setPending(true)
    setFailure(null)
    try {
      const value = await source.estimate(parsed, market)
      setInput(parsed)
      setResult(value)
      onEstimate(parsed, value, targetYear)
      setSaved(true)
    } catch (error) {
      setFailure(error instanceof DataSourceError ? error.code : 'network')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <PhotoHero photo={PHOTOS.berlinAerial} size="compact" shade={0.58}>
        <p className="eyebrow">{t.estimate.eyebrow(benchmark.anchorYear)}</p>
        <h1 className="page-title">{t.estimate.title}</h1>
        <p className="hero-lead">{t.benchmark.calculation}</p>
      </PhotoHero>

      <ContourBackdrop>
        <div className="container overlap estimate-layout">
          <form className="panel form-card a-up" onSubmit={handleSubmit} noValidate aria-labelledby="form-title">
            <h2 id="form-title" className="panel__title">
              {t.estimate.formTitleBenchmark}
            </h2>

            <Field label={t.estimate.area} id="area" error={areaInvalid ? t.estimate.areaHint : undefined} hint={t.estimate.areaHint}>
              {(describedBy) => (
                <div className="input-unit">
                  <input
                    id="area"
                    className="input"
                    inputMode="decimal"
                    value={area}
                    onChange={(e) => changeArea(e.target.value)}
                    aria-invalid={areaInvalid}
                    aria-describedby={describedBy}
                  />
                  <span aria-hidden="true">m²</span>
                </div>
              )}
            </Field>

            <div className="field">
              <p className="field__label">{t.location}</p>
              <p className="field__static">{t.benchmark.coverage}</p>
              <p className="field__hint">{t.estimate.locationNote}</p>
            </div>

            <Field label={t.estimate.horizon} id="horizon">
              <Select id="horizon" value={String(targetYear)} onChange={(v) => setTargetYear(Number(v))} options={yearOptions} />
            </Field>

            <p className="form-note">{t.estimate.excluded}</p>

            <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={pending} aria-busy={pending}>
              {pending ? t.estimate.computing : t.estimate.submitBenchmark}
              {!pending && <IconArrowRight size={18} />}
            </button>
            <p className={`form-status${failure ? ' form-status--error' : ''}`} role="status">
              {failure ? t.data.errors[failure] : saved ? t.estimate.saved : ''}
            </p>
          </form>

          <div className="results" aria-live="polite">
            {result ? (
              <Results result={result} input={input} market={market} targetYear={targetYear} />
            ) : (
              <section className="result-card on-dark result-card--loading" role="status">
                {failure ? t.data.errors[failure] : t.estimate.computing}
              </section>
            )}
          </div>
        </div>
      </ContourBackdrop>
    </>
  )
}
