import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mlDemo } from '../../src/data/mlDemo'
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
    expect(within(table).getAllByRole('cell').map((cell) => text(cell))).toEqual(['16,2 %', '11,4 %', '10,4 %'])
  })
})
