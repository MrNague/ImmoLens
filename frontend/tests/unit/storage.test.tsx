import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataSource } from '../../src/data/contract'
import { berlinSnapshot, fakeSource } from './fixtures'

vi.mock('../../src/data/sources/api', async (original) => ({
  ...(await original<typeof import('../../src/data/sources/api')>()),
  // Built on first use: this factory runs before the fixtures are imported.
  apiSource: {
    loadMarket: async () => berlinSnapshot(),
    estimate: (...args: Parameters<DataSource['estimate']>) => fakeSource(berlinSnapshot()).source.estimate(...args),
  },
}))

import App from '../../src/App'

const HISTORY = 'immolens.history.berlin.v2'

describe('storage on the device', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn()
    window.location.hash = '#/verlauf'
  })

  it('stores nothing on a first visit and starts with an empty history', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Noch keine Werte' })).toBeInTheDocument()
    expect(localStorage).toHaveLength(0)
  })

  it('stores language and theme once the visitor chooses them', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Dunkles Design aktivieren' }))
    expect(localStorage.getItem('immolens.theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'EN' }))
    expect(localStorage.getItem('immolens.lang')).toBe('en')
    expect(localStorage.getItem(HISTORY)).toBeNull()
  })

  it('saves a calculated value and removes it when the history is cleared', async () => {
    const user = userEvent.setup()
    window.location.hash = '#/schaetzung'
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Richtwert berechnen' }))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(HISTORY) ?? '[]')).toHaveLength(1))

    window.location.hash = '#/verlauf'
    await user.click(await screen.findByRole('button', { name: 'Verlauf löschen' }))
    await user.click(screen.getByRole('button', { name: 'Ja, löschen' }))
    expect(localStorage.getItem(HISTORY)).toBeNull()
  })
})
