import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import Header from '../../src/components/Header'
import History from '../../src/pages/History'
import { createEntry, exampleInput } from '../../src/data/history'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import type { Lang } from '../../src/i18n/translations'
import { applyTheme, initialTheme } from '../../src/theme'
import type { Theme } from '../../src/theme'
import { berlinResult, berlinSnapshot, renderWithMarket } from './fixtures'

function HeaderHarness() {
  const [lang, setLang] = useState<Lang>('de')
  const [theme, setTheme] = useState<Theme>('light')
  return (
    <I18nContext.Provider value={buildI18n(lang, setLang)}>
      <Header page="estimate" theme={theme} onToggleTheme={() => setTheme((v) => (v === 'dark' ? 'light' : 'dark'))} />
    </I18nContext.Provider>
  )
}

describe('theme', () => {
  it('is light unless dark was chosen before', () => {
    expect(initialTheme()).toBe('light')
    applyTheme('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(initialTheme()).toBe('dark')
  })
})

describe('Header', () => {
  it('marks the current page and switches theme and language with the keyboard', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' })
    expect(within(nav).getByRole('link', { name: 'Schätzung' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Übersicht' })).not.toHaveAttribute('aria-current')

    const toggle = screen.getByRole('button', { name: 'Dunkles Design aktivieren' })
    toggle.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Helles Design aktivieren' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: 'Valuation' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('Verlauf', () => {
  const market = berlinSnapshot()
  const input = { ...exampleInput(market), area: 75 }
  const entry = createEntry(input, berlinResult(market, 75), new Date(2026, 11, 19), 2031)

  it('lists saved values with date, value and scenario year', () => {
    renderWithMarket(<History entries={[entry]} onReuse={vi.fn()} onClear={vi.fn()} />, { market })
    const table = screen.getByRole('table', { name: 'Bisherige Werte' })
    const row = within(table).getAllByRole('row')[1]
    expect(row).toHaveTextContent('19. Dez. 2026')
    expect(row).toHaveTextContent('413.325 €')
    expect(row).toHaveTextContent('2031')
  })

  it('asks before clearing the history', async () => {
    const user = userEvent.setup()
    const onClear = vi.fn()
    renderWithMarket(<History entries={[entry]} onReuse={vi.fn()} onClear={onClear} />, { market })
    await user.click(screen.getByRole('button', { name: 'Verlauf löschen' }))
    expect(onClear).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Ja, löschen' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(screen.getByRole('button', { name: 'Verlauf löschen' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Verlauf löschen' }))
    await user.click(screen.getByRole('button', { name: 'Ja, löschen' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('shows an empty state without entries', () => {
    renderWithMarket(<History entries={[]} onReuse={vi.fn()} onClear={vi.fn()} />, { market })
    expect(screen.getByRole('heading', { name: 'Noch keine Werte' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Zur Schätzung' })).toHaveAttribute('href', '#/schaetzung')
  })

  it('reuses an entry', async () => {
    const user = userEvent.setup()
    const onReuse = vi.fn()
    renderWithMarket(<History entries={[entry]} onReuse={onReuse} onClear={vi.fn()} />, { market })
    await user.click(screen.getByRole('button', { name: 'Wert vom 19. Dez. 2026 erneut berechnen' }))
    expect(onReuse).toHaveBeenCalledWith(input)
  })
})
