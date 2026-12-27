import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import PhotoHero from '../components/PhotoHero'
import { ContourBackdrop } from '../components/ContourField'
import InflationScenario from '../components/InflationScenario'
import PriceMap from '../components/PriceMap'
import { DataSourceError } from '../data/contract'
import type { DataErrorCode } from '../data/contract'
import { KINDS, REPORTED, REPORT_URL, YEARS, findRegions, loadGermany, loadInflation as fetchInflation, scaleBand } from '../data/germany'
import type { Band, GermanyAtlas, InflationGrowth, PriceKind } from '../data/germany'
import { PHOTOS } from '../data/photos'
import { useI18n } from '../i18n/context'

const MAX_AREA = 500
const MAX_SUGGESTIONS = 8
const FIRST_REGION = '73120000' // Kaiserslautern

type Load = { status: 'loading' } | { status: 'error'; code: DataErrorCode } | { status: 'ready'; atlas: GermanyAtlas }

interface GermanyProps {
  load?: () => Promise<GermanyAtlas>
  loadInflation?: () => Promise<InflationGrowth>
}

export default function Germany({ load = loadGermany, loadInflation = fetchInflation }: GermanyProps) {
  const { t } = useI18n()
  const [state, setState] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    load().then(
      (atlas) => current && setState({ status: 'ready', atlas }),
      (error: unknown) => current && setState({ status: 'error', code: error instanceof DataSourceError ? error.code : 'network' }),
    )
    return () => {
      current = false
    }
  }, [load, attempt])

  return (
    <>
      <PhotoHero photo={PHOTOS.berlinRummelsburg} size="page" shade={0.6}>
        <div className="page-hero a-up">
          <div>
            <p className="pill-badge glass">
              <span className="pill-badge__label">{t.germanyPage.badgeLabel}</span>
              {t.germanyPage.badge}
            </p>
            <h1 className="display-title">{t.germanyPage.title}</h1>
            <p className="hero-lead">{t.germanyPage.lead}</p>
          </div>
        </div>
      </PhotoHero>
      <ContourBackdrop>
        <div className="container section section--tight">
          {state.status === 'loading' && <p role="status">{t.data.loading}</p>}
          {state.status === 'error' && (
            <div role="alert" className="germany__error">
              <p>{t.data.errors[state.code]}</p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  setState({ status: 'loading' })
                  setAttempt((n) => n + 1)
                }}
              >
                {t.data.retry}
              </button>
            </div>
          )}
          {state.status === 'ready' && <Explorer atlas={state.atlas} loadInflation={loadInflation} />}
        </div>
      </ContourBackdrop>
    </>
  )
}

function Explorer({ atlas, loadInflation }: { atlas: GermanyAtlas; loadInflation: () => Promise<InflationGrowth> }) {
  const { t, f } = useI18n()
  const g = t.germanyPage
  const [selected, setSelected] = useState(() => (atlas.regions[FIRST_REGION] ? FIRST_REGION : Object.keys(atlas.regions)[0]))
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<string[] | null>(null)
  const [kind, setKind] = useState<PriceKind>('new')
  const [areaText, setAreaText] = useState('80')
  const names = useMemo(
    () =>
      Object.values(atlas.regions)
        .map((r) => r.name)
        .sort((a, b) => a.localeCompare(b, 'de')),
    [atlas],
  )

  const region = atlas.regions[selected]
  const parsed = areaText.trim() === '' ? NaN : Number(areaText.replace(',', '.'))
  const area = parsed > 0 && parsed <= MAX_AREA ? parsed : null
  const formatBand = ([low, high]: Band) =>
    low === null ? g.below(f.euro(high ?? 0)) : high === null ? g.from(f.euro(low)) : g.between(f.int(Math.round(low)), f.euro(low), f.euro(high))
  const band = region.years['2024'][kind]

  function select(id: string) {
    setSelected(id)
    setQuery(atlas.regions[id].name)
    setMatches(null)
  }

  function type(text: string) {
    setQuery(text)
    setMatches(null)
    // Picking a suggestion fills in the full name; no need to press Enter.
    const id = Object.keys(atlas.regions).find((key) => atlas.regions[key].name === text)
    if (id) setSelected(id)
  }

  function search(event: FormEvent) {
    event.preventDefault()
    if (query.trim() === '') return
    const found = findRegions(atlas, query)
    if (found.length === 1) select(found[0])
    else setMatches(found)
  }

  return (
    <>
      <div className="germany__filters">
        <form className="field germany__search" role="search" onSubmit={search}>
          <label className="field__label" htmlFor="region">
            {g.search}
          </label>
          <input
            id="region"
            className="input"
            list="region-names"
            autoComplete="off"
            enterKeyHint="search"
            placeholder={g.placeholder}
            value={query}
            onChange={(e) => type(e.target.value)}
            aria-describedby="region-matches"
          />
          <datalist id="region-names">
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </form>
        <div className="field">
          <span className="field__label" id="kind-label">
            {g.kind}
          </span>
          <div className="germany__kinds" role="group" aria-labelledby="kind-label">
            {KINDS.map((k) => (
              <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>
                {g.kinds[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="field germany__area">
          <label className="field__label" htmlFor="germany-area">
            {g.area}
          </label>
          <div className="input-unit">
            <input
              id="germany-area"
              className="input"
              inputMode="decimal"
              value={areaText}
              onChange={(e) => setAreaText(e.target.value)}
              aria-invalid={area === null}
              aria-describedby={area === null ? 'germany-area-error' : undefined}
            />
            <span aria-hidden="true">m²</span>
          </div>
        </div>
      </div>
      {area === null && (
        <p id="germany-area-error" className="field__error">
          {g.areaError(MAX_AREA)}
        </p>
      )}
      <div id="region-matches" aria-live="polite">
        {matches?.length === 0 && <p className="field__error">{g.noMatch}</p>}
        {matches && matches.length > 0 && (
          <div className="germany__matches">
            <p>{g.severalMatches(matches.length)}</p>
            {matches.slice(0, MAX_SUGGESTIONS).map((id) => (
              <button key={id} type="button" className="link-btn" onClick={() => select(id)}>
                {atlas.regions[id].name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="germany__grid">
        <section aria-labelledby="region-name">
          <div aria-live="polite">
            <h2 id="region-name" className="germany__name">
              {region.name}
            </h2>
            <p className="muted">{region.state}</p>
            <p className="germany__value">{area === null ? '–' : formatBand(scaleBand(band, area))}</p>
            <p className="germany__per">
              {g.perM2(formatBand(band))}
              {area !== null && ` · ${areaText.trim()} m²`} · 2024
            </p>
          </div>
          <table className="germany__table">
            <caption className="sr-only">{g.tableCaption(region.name)}</caption>
            <thead>
              <tr>
                <th scope="col">{g.year}</th>
                <th scope="col">{g.perM2Head}</th>
                <th scope="col">{area === null ? g.area : g.forArea(areaText.trim())}</th>
              </tr>
            </thead>
            <tbody>
              {YEARS.map((year) => (
                <tr key={year}>
                  <th scope="row">{year}</th>
                  <td>{formatBand(region.years[year][kind])}</td>
                  <td>{area === null ? '–' : formatBand(scaleBand(region.years[year][kind], area))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="germany__notes">
            <p>{g.noteScope}</p>
            <p>{g.noteEstimated(REPORTED[kind].share, REPORTED[kind].figure)}</p>
            <p>
              {t.sources.source}: <a href={REPORT_URL}>{atlas.source}</a>; {t.sources.ownCalc}
            </p>
          </div>
          <InflationScenario
            band={area === null ? null : scaleBand(band, area)}
            kind={kind}
            areaLabel={areaText.trim()}
            formatBand={formatBand}
            load={loadInflation}
          />
        </section>
        <section aria-labelledby="map-title">
          <h2 id="map-title" className="germany__map-title">
            {g.mapTitle[kind]}
          </h2>
          <PriceMap atlas={atlas} kind={kind} selected={selected} onSelect={select} formatBand={formatBand} label={g.mapLabel} />
        </section>
      </div>
    </>
  )
}
