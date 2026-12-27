import { useState } from 'react'
import { Field, Select } from '../components/FormFields'
import { ContourBackdrop } from '../components/ContourField'
import LineChart from '../components/LineChart'
import PhotoHero from '../components/PhotoHero'
import { demoMonth, demoPrice, mlDemo } from '../data/mlDemo'
import type { DemoQuestion } from '../data/mlDemo'
import { PHOTOS } from '../data/photos'
import { useI18n } from '../i18n/context'

const { trees, homes, test_error: testError, train_error: trainError } = mlDemo
const TICKS = [0, 25, 50, 75, 100].filter((n) => n <= trees).map((index) => ({ index, label: String(index) }))

const { min_area: minArea, max_area: maxArea } = mlDemo.calculator
const REGIONS = Object.fromEntries(Object.keys(mlDemo.calculator.prices).map((name) => [name, name]))

/** Replays a recorded training run. All data are synthetic, which the page says at the top and in every table. */
export default function MlDemo() {
  const { t, f } = useI18n()
  const g = t.mlDemo
  const [count, setCount] = useState(trees)
  const format = new Intl.NumberFormat(t.locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const error = (value: number) => format.format(value / 100)
  const month = (value: string) => f.monthYear(demoMonth(value))
  const last = testError[trees]
  const list = new Intl.ListFormat(t.locale, { type: 'disjunction' })

  function question({ feature, example }: DemoQuestion): string {
    const ask = g.questions[feature]
    if (Array.isArray(example)) return ask(list.format(example.map((name) => g.conditions[name] ?? name)))
    if (typeof example === 'string') return ask(month(example))
    // Whole numbers lie on either side of a threshold such as 32.5; only distances have decimals.
    return ask(feature === 'station_km' ? example.toLocaleString(t.locale) : String(Math.floor(example)))
  }

  const results = [
    { name: g.simple, note: g.simpleNote, value: mlDemo.simple_error },
    { name: g.model(trees), note: g.modelNote, value: last },
    { name: g.lowest, note: g.lowestNote, value: mlDemo.lowest_error },
  ]

  return (
    <>
      <PhotoHero photo={PHOTOS.frankfurtAerial} size="page" shade={0.6}>
        <div className="page-hero a-up">
          <div>
            <p className="pill-badge glass">
              <span className="pill-badge__label">{g.badgeLabel}</span>
              {g.badge}
            </p>
            <h1 className="display-title">{g.title}</h1>
            <p className="hero-lead">{g.lead}</p>
          </div>
        </div>
      </PhotoHero>
      <p className="ml-demo__banner" role="note">
        <strong className="container">{g.banner}</strong>
      </p>
      <ContourBackdrop>
        <div className="container section section--tight ml-demo">
          <section aria-labelledby="ml-data">
            <h2 id="ml-data">{g.dataTitle}</h2>
            <p>{g.dataWarning}</p>
            <p>{g.dataText(f.int(mlDemo.rows), mlDemo.regions, month(mlDemo.first_month), month(mlDemo.last_month))}</p>
            <div className="ml-demo__scroll" role="region" aria-label={g.homesCaption} tabIndex={0}>
              <table className="ml-demo__table">
                <caption>{g.homesCaption}</caption>
                <thead>
                  <tr>
                    <th scope="col">{g.region}</th>
                    <th scope="col">{g.type}</th>
                    <th scope="col">{t.livingArea}</th>
                    <th scope="col">{g.year}</th>
                    <th scope="col">{g.condition}</th>
                    <th scope="col">{g.inventedPrice}</th>
                  </tr>
                </thead>
                <tbody>
                  {homes.map((home, i) => (
                    <tr key={home.month}>
                      <th scope="row">
                        {i + 1}. {home.region}
                      </th>
                      <td>{g.types[home.type]}</td>
                      <td>{home.area} m²</td>
                      <td>{home.year}</td>
                      <td>{g.conditions[home.condition]}</td>
                      <td>{f.euro(home.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="ml-training">
            <h2 id="ml-training">{g.trainingTitle}</h2>
            <p>{g.trainingText}</p>
            <p>{g.questionsText(f.int(mlDemo.questions.reduce((sum, q) => sum + q.count, 0)), trees)}</p>
            <table className="ml-demo__table ml-demo__questions">
              <caption>{g.questionsCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{g.question}</th>
                  <th scope="col">{g.questionCount}</th>
                </tr>
              </thead>
              <tbody>
                {mlDemo.questions.map((q) => (
                  <tr key={q.feature}>
                    <th scope="row">{question(q)}</th>
                    <td>{f.int(q.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-demo__slider">
              <label htmlFor="ml-trees">{g.slider}</label>
              <input
                id="ml-trees"
                type="range"
                min={0}
                max={trees}
                value={count}
                aria-valuetext={g.sliderValue(count, error(testError[count]))}
                onChange={(e) => setCount(Number(e.target.value))}
              />
              <output htmlFor="ml-trees">{g.sliderValue(count, error(testError[count]))}</output>
            </div>
            <div className="ml-demo__grid">
              <figure>
                <figcaption>{g.chartTitle}</figcaption>
                <LineChart
                  points={testError.map((value) => ({ value }))}
                  ariaLabel={g.chartLabel(error(testError[0]), error(last), trees)}
                  height={260}
                  xTicks={TICKS}
                  yAxis="left"
                  formatY={(v) => `${f.int(v)} %`}
                  activeIndex={count}
                />
                <p className="ml-demo__axis">{g.slider}</p>
              </figure>
              <table className="ml-demo__table">
                <caption>{g.estimatesCaption(count)}</caption>
                <thead>
                  <tr>
                    <th scope="col">{g.region}</th>
                    <th scope="col">{g.inventedPrice}</th>
                    <th scope="col">{g.estimate}</th>
                  </tr>
                </thead>
                <tbody>
                  {homes.map((home, i) => (
                    <tr key={home.month}>
                      <th scope="row">
                        {i + 1}. {home.region}
                      </th>
                      <td>{f.euro(home.price)}</td>
                      <td>{f.euro(home.estimates[count])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="ml-evaluation">
            <h2 id="ml-evaluation">{g.evaluationTitle}</h2>
            <p>{g.evaluationText(f.int(mlDemo.train_rows), f.int(mlDemo.test_rows), month(mlDemo.test_from))}</p>
            <table className="ml-demo__table ml-demo__results">
              <caption>{g.resultsCaption}</caption>
              <tbody>
                {results.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">
                      {row.name}
                      <span>{row.note}</span>
                    </th>
                    <td>{error(row.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <Calculator />

          <section aria-labelledby="ml-limits">
            <h2 id="ml-limits">{g.limitsTitle}</h2>
            <ul>
              <li>{g.limitNoise(f.int(mlDemo.noise * 100), error(mlDemo.lowest_error))}</li>
              <li>{g.limitTraining(error(trainError[trees]))}</li>
              <li>{g.limitMarket}</li>
              <li>{g.limitReplay}</li>
            </ul>
          </section>
        </div>
      </ContourBackdrop>
    </>
  )
}

/** Looks up the finished model's price for a typical flat. */
function Calculator() {
  const { t, f } = useI18n()
  const g = t.mlDemo
  const [region, setRegion] = useState(() => Object.keys(REGIONS)[0])
  const [areaText, setAreaText] = useState('80')
  const area = Math.round(Number(areaText.replace(',', '.')))
  const price = areaText.trim() === '' ? null : demoPrice(region, area)

  return (
    <section aria-labelledby="ml-calculator">
      <h2 id="ml-calculator">{g.calculatorTitle}</h2>
      <p>{g.calculatorText(mlDemo.calculator.year_built, g.conditions[mlDemo.calculator.condition], f.monthYear(demoMonth(mlDemo.last_month)))}</p>
      <div className="ml-demo__calculator">
        <Field label={g.region} id="ml-region">
          <Select id="ml-region" value={region} onChange={setRegion} options={REGIONS} />
        </Field>
        <Field label={t.livingArea} id="ml-area" error={price === null ? g.areaError(minArea, maxArea) : undefined}>
          {(describedBy) => (
            <div className="input-unit">
              <input
                id="ml-area"
                className="input"
                inputMode="decimal"
                value={areaText}
                onChange={(e) => setAreaText(e.target.value)}
                aria-invalid={price === null}
                aria-describedby={describedBy}
              />
              <span aria-hidden="true">m²</span>
            </div>
          )}
        </Field>
        <div className="ml-demo__price" role="status">
          <span>{g.inventedPrice}</span>
          <strong>{price === null ? '–' : `≈ ${f.price(price)}`}</strong>
          {price !== null && <span>{f.perM2(price / area)}</span>}
        </div>
      </div>
    </section>
  )
}
