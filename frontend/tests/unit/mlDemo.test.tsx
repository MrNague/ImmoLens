import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DemoCalculator from '../../src/components/DemoCalculator'
import { mlDemo } from '../../src/data/mlDemo'
import { demoPrice, loadDemoModel, predict } from '../../src/data/mlDemoModel'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import type { Lang } from '../../src/i18n/translations'
import MlDemo from '../../src/pages/MlDemo'
import { pageFromHash } from '../../src/routes'
import checks from './ml-demo-checks.json'

const renderPage = (lang: Lang = 'de') =>
  render(
    <I18nContext.Provider value={buildI18n(lang, () => {})}>
      <MlDemo />
    </I18nContext.Provider>,
  )

const text = (element: HTMLElement) => element.textContent?.replaceAll('\u00a0', ' ')

describe('recorded training', () => {
  it('is synthetic and complete', () => {
    expect(mlDemo.data_mode).toBe('synthetic')
    expect(mlDemo.train_rows + mlDemo.test_rows).toBe(mlDemo.rows)
    for (const series of [mlDemo.train_error, mlDemo.test_error, ...mlDemo.homes.map((h) => h.estimates)]) {
      expect(series).toHaveLength(mlDemo.trees + 1)
    }
  })

  it('supports what the page says about it', () => {
    const last = mlDemo.test_error[mlDemo.trees]
    expect(last).toBeLessThan(mlDemo.simple_error)
    expect(last).toBeGreaterThan(mlDemo.lowest_error)
    // "The model has memorised some of the random part" of the training listings.
    expect(mlDemo.train_error[mlDemo.trees]).toBeLessThan(mlDemo.lowest_error)
  })
})

describe('ML demo page', () => {
  it('says first that all prices are invented, in both languages', () => {
    expect(pageFromHash('#/ml-demo')).toBe('mlDemo')
    const { unmount } = renderPage()
    expect(screen.getByRole('note')).toHaveTextContent('Alle Preise sind erfunden')
    unmount()
    renderPage('en')
    expect(screen.getByRole('note')).toHaveTextContent('all prices are invented')
  })

  it('lists the real questions of the trees', () => {
    renderPage()
    const table = screen.getByRole('table', { name: 'Fragen der Bäume in diesem Modell' })
    const rows = within(table).getAllByRole('row').slice(1).map((row) => text(row))
    expect(rows).toHaveLength(14)
    expect(rows[0]).toBe('Ist die Fläche größer als 61 m²?943')
    expect(rows).toContain('Hat sie mehr als 1 Badezimmer?49')
    expect(rows).toContain('Hat sie eine Garage?85')
    expect(rows).toContain('Ist der Zustand neuwertig oder gepflegt?269')
    expect(rows).toContain('Wurde sie nach September 2021 angeboten?688')
  })

  it('replays the training with the slider', () => {
    renderPage()
    const slider = screen.getByRole('slider', { name: 'Anzahl der Bäume' })
    expect(slider).toHaveValue(String(mlDemo.trees))
    fireEvent.change(slider, { target: { value: '0' } })

    expect(slider.getAttribute('aria-valuetext')).toMatch(/^0 Bäume: /)
    const rows = within(screen.getByRole('table', { name: 'Schätzungen mit 0 Bäumen' })).getAllByRole('row').slice(1)
    const estimates = rows.map((row) => text(within(row).getAllByRole('cell')[1]))
    expect(new Set(estimates).size).toBe(1)

    fireEvent.change(slider, { target: { value: '1' } })
    expect(screen.getByRole('table', { name: 'Schätzungen mit 1 Baum' })).toBeInTheDocument()
  })

  it('compares the model with the simple calculation and the lowest possible error', () => {
    renderPage()
    const table = screen.getByRole('table', { name: 'Mittlerer Fehler in Prozent des Preises' })
    expect(within(table).getAllByRole('cell').map((cell) => text(cell))).toEqual(['16,6 %', '11,3 %', '10,4 %'])
  })
})

describe('calculator', () => {
  const home = {
    region: 'Berlin', type: 'wohnung', area: 80, rooms: 3, year: 1990, condition: 'gepflegt', floor: 1,
    stationKm: 1, bathrooms: 1, balcony: false, garden: false, kitchen: false, garage: false,
  }

  it('gives the same prices as the Python model', async () => {
    const model = await loadDemoModel()
    expect(model.trees).toHaveLength(mlDemo.trees)
    expect(checks.length).toBeGreaterThan(20)
    for (const { values, price } of checks) {
      expect(Math.abs(predict(model, values) / price - 1)).toBeLessThan(0.001)
    }
  })

  it('uses every input', async () => {
    const model = await loadDemoModel()
    const base = demoPrice(model, home)
    const changes = [
      { region: 'München' }, { type: 'haus', floor: 0 }, { area: 120 }, { rooms: 5 }, { year: 2020 },
      { condition: 'renovierung' }, { floor: 5 }, { stationKm: 7 }, { bathrooms: 2 },
      { balcony: true }, { garden: true }, { kitchen: true }, { garage: true },
    ]
    for (const change of changes) {
      expect(demoPrice(model, { ...home, ...change }), JSON.stringify(change)).not.toBe(base)
    }
  })

  it('never lowers the price for equipment or bathrooms', async () => {
    const model = await loadDemoModel()
    for (const region of mlDemo.calculator.regions) {
      for (const area of [30, 55, 80, 120, 180]) {
        const plain = { ...home, region, area }
        const price = demoPrice(model, plain)
        for (const extra of [{ balcony: true }, { garden: true }, { kitchen: true }, { garage: true }, { bathrooms: 2 }]) {
          expect(demoPrice(model, { ...plain, ...extra })).toBeGreaterThanOrEqual(price * 0.99999)
        }
      }
    }
  })

  const renderCalculator = (load = loadDemoModel) =>
    render(
      <I18nContext.Provider value={buildI18n('de', () => {})}>
        <DemoCalculator load={load} />
      </I18nContext.Provider>,
    )
  const result = () => text(screen.getByRole('status'))

  it('reacts to the form and rejects values outside the data', async () => {
    renderCalculator()
    await waitFor(() => expect(result()).toMatch(/^Erfundener Preis≈ [\d.]+ €/))
    const before = result()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Garage' }))
    expect(result()).not.toBe(before)

    fireEvent.change(screen.getByLabelText('Wohnfläche'), { target: { value: '24' } })
    expect(result()).toBe('Erfundener Preis–')
    expect(screen.getByText('Bitte einen Wert von 25 bis 220 eingeben.')).toBeInTheDocument()
  })

  it('hides the floor for houses and keeps the rooms within the data', async () => {
    renderCalculator()
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: 'haus' } })
    expect(screen.queryByLabelText('Stockwerk')).toBeNull()
    fireEvent.change(screen.getByLabelText('Zimmer'), { target: { value: '9' } })
    fireEvent.change(screen.getByLabelText('Art'), { target: { value: 'wohnung' } })
    expect(screen.getByLabelText('Zimmer')).toHaveValue('8')
    await waitFor(() => expect(result()).toMatch(/≈/))
  })

  it('says so when the model cannot be loaded', async () => {
    renderCalculator(() => Promise.reject(new Error('offline')))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
