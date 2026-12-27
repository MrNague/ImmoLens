import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Estimate from '../../src/pages/Estimate'
import { exampleInput } from '../../src/data/history'
import { DEFAULT_SCENARIO_YEAR } from '../../src/data/scenario'
import { REPORT_URL, berlinResult, berlinSnapshot, fakeSource, renderWithMarket } from './fixtures'

function setup() {
  const market = berlinSnapshot()
  const { source, calls } = fakeSource(market)
  const onEstimate = vi.fn()
  renderWithMarket(<Estimate initialInput={{ ...exampleInput(market), area: 75 }} onEstimate={onEstimate} />, { market, source })
  return { market, calls, onEstimate }
}

describe('Schätzung (Berlin)', () => {
  it('names the reference price, the coverage and the source', async () => {
    setup()
    expect(await screen.findByRole('heading', { name: /Richtwert.*75 m² · Referenzjahr 2025/ })).toBeInTheDocument()
    expect(screen.getByText('Berlin, gesamtes Stadtgebiet')).toBeInTheDocument()
    expect(screen.getByText('5.511 € je m² × 75 m² = 413.325 €')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'Referenzpreis je m² (Jahresmittel 2025)' })).toBeInTheDocument()
    const source = screen.getByRole('link', { name: /Gutachterausschuss für Grundstückswerte in Berlin, Immobilienmarktbericht Berlin 2025/ })
    expect(source).toHaveAttribute('href', REPORT_URL)
  })

  it('says why there is no price range when the bounds are missing', async () => {
    setup()
    expect(await screen.findByText('Keine Preisspanne verfügbar.')).toBeInTheDocument()
    expect(screen.getByText(/keine Streuung/)).toBeInTheDocument()
    expect(screen.queryByText(/Preisspanne \(10–90 %\)/)).not.toBeInTheDocument()
  })

  it('shows the range when the API returns bounds', async () => {
    const market = berlinSnapshot()
    const { source } = fakeSource(market, (input) => ({ ...berlinResult(market, input.area), low: 380_000, high: 450_000 }))
    renderWithMarket(<Estimate initialInput={exampleInput(market)} onEstimate={vi.fn()} />, { market, source })
    expect(await screen.findByText(/Preisspanne/, { selector: 'p' })).toHaveTextContent('380.000 € – 450.000 €')
    expect(screen.queryByText('Keine Preisspanne verfügbar.')).not.toBeInTheDocument()
  })

  it('only asks for the living area in the Berlin pilot', async () => {
    setup()
    await screen.findByText('Keine Preisspanne verfügbar.')
    expect(screen.getByLabelText('Wohnfläche')).toBeInTheDocument()
    expect(screen.queryByLabelText('Baujahr')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Zimmer')).not.toBeInTheDocument()
  })

  it('rejects an area outside 15–500 m² and moves focus to the field', async () => {
    const user = userEvent.setup()
    const { onEstimate } = setup()
    const area = screen.getByLabelText('Wohnfläche')
    await user.clear(area)
    await user.type(area, '5')
    await user.click(screen.getByRole('button', { name: /Richtwert berechnen/ }))
    expect(area).toHaveAttribute('aria-invalid', 'true')
    expect(area).toHaveFocus()
    expect(area).toHaveAccessibleDescription(/Zwischen 15 und 500 m²/)
    expect(onEstimate).not.toHaveBeenCalled()
  })

  it('submits a valid area with the chosen scenario year', async () => {
    const user = userEvent.setup()
    const { calls, onEstimate } = setup()
    const area = screen.getByLabelText('Wohnfläche')
    await user.clear(area)
    await user.type(area, '62,5')
    await user.click(screen.getByRole('button', { name: /Richtwert berechnen/ }))
    await waitFor(() => expect(onEstimate).toHaveBeenCalledTimes(1))
    expect(calls.at(-1)).toMatchObject({ address: 'Berlin', type: 'wohnung', area: 62.5, floor: 0, balcony: false, garden: false })
    expect(onEstimate.mock.calls[0][2]).toBe(DEFAULT_SCENARIO_YEAR)
    expect(screen.getByRole('status')).toHaveTextContent('Gespeichert im Verlauf dieses Browsers.')
  })
})
