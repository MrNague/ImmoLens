import { useMemo } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import PhotoHero from '../components/PhotoHero'
import { ContourBackdrop } from '../components/ContourField'
import { DestatisNote, LicenceNote } from '../components/SourceNotes'
import { annualPrices } from '../data/annual'
import { exampleInput } from '../data/history'
import { PHOTOS } from '../data/photos'
import { useMarket } from '../data/source'
import { useEstimate } from '../data/useEstimate'
import { useI18n } from '../i18n/context'

function MethodHero({ lead, aside, stats }: { lead: string; aside?: ReactNode; stats: { label: string; value: string; note: string }[] }) {
  const { t } = useI18n()
  return (
    <PhotoHero photo={PHOTOS.frankfurtAerial} size="page" shade={0.55}>
      <div className="page-hero a-up">
        <div className="page-hero__text">
          <p className="pill-badge glass">
            <span className="pill-badge__label">{t.method.badgeLabel}</span>
            {t.method.badge}
          </p>
          <h1 className="display-title">{t.method.title}</h1>
          <p className="hero-lead">{lead}</p>
        </div>
        {aside}
      </div>
      <dl className={`stat-row stat-row--${stats.length} a-up`} style={{ animationDelay: '.3s' }}>
        {stats.map((s) => (
          <div className="stat glass" key={s.label}>
            <dt>{s.label}</dt>
            <dd className="stat__value">{s.value}</dd>
            <dd className="stat__note">{s.note}</dd>
          </div>
        ))}
      </dl>
    </PhotoHero>
  )
}

function Toc({ items }: { items: { id: string; label: string }[] }) {
  const { t } = useI18n()
  return (
    <nav className="toc" aria-labelledby="toc-title">
      <p id="toc-title" className="toc__title">
        {t.method.toc}
      </p>
      <ol>
        {items.map((item, i) => (
          <li key={item.id}>
            <a href={`#${item.id}`} onClick={(e) => jumpTo(e, item.id)}>
              <span className="toc__num">{i + 1}</span> {item.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** In-page links without touching the hash (it holds the route). */
function jumpTo(event: MouseEvent, id: string) {
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  target.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  target.focus({ preventScroll: true })
}

export default function Method() {
  const { t, f } = useI18n()
  const { market } = useMarket()
  const benchmark = market.benchmark
  const annual = annualPrices(market)
  const input = useMemo(() => exampleInput(market), [market])
  const inflation = useEstimate(input)?.inflation ?? null
  const pct = new Intl.NumberFormat(t.locale, { style: 'percent', maximumFractionDigits: 1 })
  const longRun = market.priceIndex?.longRun
  const s = t.method.sections
  const sections = [
    { id: 'quelle', label: s.source },
    { id: 'rechnung', label: s.calc },
    { id: 'zeit', label: s.time },
    { id: 'inflation', label: s.inflation },
    { id: 'grenzen', label: s.limits },
  ]

  return (
    <>
      <MethodHero
        lead={t.method.lead}
        aside={
          <div className="formula-card glass">
            <p className="eyebrow">{t.method.formulaLabel}</p>
            <p className="formula">
              <strong>{t.method.formulaResult}</strong>
              <span className="formula__op">=</span>
              <span>{t.livingArea}</span>
              <span className="formula__term">
                <span className="formula__op">×</span>
                <span>
                  {f.euro(benchmark.anchorPricePerM2)} {t.perM2}
                </span>
              </span>
            </p>
            <p className="formula-card__note">{t.method.formulaNote(benchmark.anchorYear)}</p>
          </div>
        }
        stats={[
          { label: t.method.stats.years, value: f.int(annual.length), note: `${annual[0].year}–${annual[annual.length - 1].year}` },
          { label: t.method.stats.area, value: market.national.name, note: t.method.stats.areaNote },
          { label: t.method.stats.inflation, value: t.method.stats.inflationValue, note: t.method.stats.inflationNote(inflation?.referenceYear ?? null) },
          { label: t.method.stats.range, value: t.method.stats.rangeValue, note: t.method.stats.rangeNote },
        ]}
      />

      <ContourBackdrop>
        <div className="container section method-layout">
          <Toc items={sections} />
          <div className="method-content">
            <section id="quelle" tabIndex={-1} aria-labelledby="h-quelle" className="method-section">
              <h2 id="h-quelle">
                1 {s.source}
              </h2>
              <p>
                {t.method.sourceText1}
                {market.source.url ? <a href={market.source.url}>{market.source.name}</a> : market.source.name}
                {t.method.sourceText2}
              </p>
              <div className="table-scroll">
                <table className="data-table data-table--compact">
                  <thead>
                    <tr>
                      <th scope="col">{t.method.table.year}</th>
                      <th scope="col" className="num">
                        {t.method.table.price}
                      </th>
                      <th scope="col" className="num">
                        {t.method.table.change}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {annual.map((p, i) => (
                      <tr key={p.year} className={i === annual.length - 1 ? 'strong' : undefined}>
                        <th scope="row">{p.year}</th>
                        <td className="num">{f.euro(p.pricePerM2)}</td>
                        <td className="num">{p.change === null ? '–' : f.percent(p.change)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small muted">
                {t.method.tableNote} <LicenceNote license={market.source.license} /> ·{' '}
                <a href={benchmark.anchorSourceUrl}>
                  {t.benchmark.anchorSource} {benchmark.anchorYear}
                </a>
              </p>
            </section>

            <section id="rechnung" tabIndex={-1} aria-labelledby="h-rechnung" className="method-section">
              <h2 id="h-rechnung">2 {s.calc}</h2>
              <p>{t.method.calcText}</p>
              <p className="formula formula--panel">
                <strong>{t.method.formulaResult}</strong>
                <span className="formula__op">=</span>
                <span>{t.livingArea}</span>
                <span className="formula__op">×</span>
                <span>{t.benchmark.anchor}</span>
              </p>
            </section>

            <section id="zeit" tabIndex={-1} aria-labelledby="h-zeit" className="method-section">
              <h2 id="h-zeit">3 {s.time}</h2>
              <p>{t.method.timeText}</p>
              {longRun && <p>{t.method.longRun(pct.format(longRun.growth), longRun.fromYear, longRun.toYear)}</p>}
            </section>

            <section id="inflation" tabIndex={-1} aria-labelledby="h-inflation" className="method-section">
              <h2 id="h-inflation">4 {s.inflation}</h2>
              <p>
                {t.method.inflationText1(inflation?.referenceYear ?? null)}
                {inflation ? <a href={inflation.sourceUrl}>{t.method.destatis}</a> : t.method.destatis}
                {t.method.inflationText2(inflation ? pct.format(inflation.assumedRate) : null)}
              </p>
              <p className="small muted">
                <DestatisNote url={inflation?.sourceUrl} />
              </p>
            </section>

            <section id="grenzen" tabIndex={-1} aria-labelledby="h-grenzen" className="method-section">
              <h2 id="h-grenzen">5 {s.limits}</h2>
              <ul className="limits">
                {t.method.limits.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </ContourBackdrop>
    </>
  )
}
