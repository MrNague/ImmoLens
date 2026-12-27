import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { demoPrice, mlDemo } from '../../src/data/mlDemo'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import type { Lang } from '../../src/i18n/translations'
import MlDemo from '../../src/pages/MlDemo'
import { pageFromHash } from '../../src/routes'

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
    expect(rows).toHaveLength(11)
    expect(rows[0]).toBe('Ist die Fläche größer als 32 m²?616')
    expect(rows).toContain('Ist der Zustand neuwertig oder gepflegt?254')
    expect(rows).toContain('Wurde sie nach August 2021 angeboten?441')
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

  it('calculates an invented price for a region and floor area', () => {
    renderPage()
    const result = () => text(within(screen.getByRole('region', { name: '4. Der Rechner' })).getByRole('status'))
    const before = result()
    expect(before).toMatch(/^Erfundener Preis≈ [\d.]+ €/)

    fireEvent.change(screen.getByRole('combobox', { name: 'Region' }), { target: { value: 'München' } })
    expect(result()).not.toBe(before)
    fireEvent.change(screen.getByLabelText('Wohnfläche'), { target: { value: '29' } })
    expect(result()).toBe('Erfundener Preis–')
    expect(screen.getByText('Bitte eine Wohnfläche von 30 bis 200 m² eingeben.')).toBeInTheDocument()

    expect(demoPrice('München', 200)).toBeGreaterThan(demoPrice('München', 30)!)
    expect(demoPrice('München', 201)).toBeNull()
  })

  it('compares the model with the simple calculation and the lowest possible error', () => {
    renderPage()
    const table = screen.getByRole('table', { name: 'Mittlerer Fehler in Prozent des Preises' })
    expect(within(table).getAllByRole('cell').map((cell) => text(cell))).toEqual(['16,2 %', '11,4 %', '10,4 %'])
  })
})
