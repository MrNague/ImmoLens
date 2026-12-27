import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DataSourceError } from '../../src/data/contract'
import { findRegions, priceClasses, scaleBand, toInflation } from '../../src/data/germany'
import type { Band, GermanyAtlas } from '../../src/data/germany'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import type { Lang } from '../../src/i18n/translations'
import Germany from '../../src/pages/Germany'

function region(name: string, state: string, new2024: Band, new2023: Band, detached: Band) {
  return { name, state, path: 'M0,0 10,0 10,10Z', years: { '2023': { new: new2023, detached }, '2024': { new: new2024, detached } } }
}

const atlas: GermanyAtlas = {
  source: 'AK OGA, Immobilienmarktbericht Deutschland 2025',
  viewBox: '0 0 10 10',
  regions: {
    '73120000': region('Kaiserslautern', 'Rheinland-Pfalz', [3800, 4115], [3430, 3800], [2000, 2250]),
    '73350000': region('Kaiserslautern, Ldkr.', 'Rheinland-Pfalz', [null, 3430], [null, 3430], [2250, 2500]),
    '91620000': region('München', 'Bayern', [5683, null], [5683, null], [3500, null]),
    '91840000': region('München, Ldkr.', 'Bayern', [5683, null], [5683, null], [3500, null]),
    '32410001': region('Hannover, Region- Stadt Hannover', 'Niedersachsen', [5021, 5683], [5021, 5683], [3500, null]),
  },
}

const inflation = toInflation({
  base_year: 2024,
  assumed_annual_rate: 0.02,
  source_url: 'https://www.destatis.de/',
  points: [
    { month: '2026-11-01', factor: 1.05503, source: 'observed' },
    { month: '2030-07-01', factor: 1.13446, source: 'assumption' },
    { month: '2050-07-01', factor: 1.68575, source: 'assumption' },
  ],
})

function renderPage(load = async () => atlas, lang: Lang = 'de', loadInflation = async () => inflation) {
  return render(
    <I18nContext.Provider value={buildI18n(lang, () => {})}>
      <Germany load={load} loadInflation={loadInflation} />
    </I18nContext.Provider>,
  )
}

/** Intl puts a no-break space before the euro sign. */
const text = (element: HTMLElement) => element.textContent?.replaceAll('\u00a0', ' ')

describe('regional data', () => {
  it('finds areas by exact name first, with or without umlauts', () => {
    expect(findRegions(atlas, 'kaiserslautern')).toEqual(['73120000'])
    for (const spelling of ['München', 'munchen', 'Muenchen']) expect(findRegions(atlas, spelling)).toEqual(['91620000'])
    expect(findRegions(atlas, 'Mün')).toEqual(['91620000', '91840000'])
    expect(findRegions(atlas, 'stadt hannover')).toEqual(['32410001'])
    expect(findRegions(atlas, 'Atlantis')).toEqual([])
    expect(findRegions(atlas, '  ')).toEqual([])
  })

  it('orders the classes of both years and scales open bands', () => {
    expect(priceClasses(atlas, 'new').map((band) => band[0])).toEqual([null, 3430, 3800, 5021, 5683])
    expect(scaleBand([5683, null], 80)).toEqual([454640, null])
  })
})

describe('Deutschland', () => {
  it('shows the price range of the area for the floor area and both years', async () => {
    const user = userEvent.setup()
    renderPage()
    const heading = await screen.findByRole('heading', { name: 'Kaiserslautern' })
    expect(text(heading.parentElement!)).toContain('304.000 bis unter 329.200 €')
    const rows = within(screen.getByRole('table', { name: /Preisklassen/ })).getAllByRole('row')
    expect(text(rows[2])).toBe('20233.430 bis unter 3.800 €274.400 bis unter 304.000 €')

    const area = screen.getByLabelText('Wohnfläche')
    await user.clear(area)
    expect(screen.getByText('Bitte eine Wohnfläche bis 500 m² eingeben.')).toBeInTheDocument()
    await user.type(area, '100')
    expect(text(heading.parentElement!)).toContain('380.000 bis unter 411.500 €')
  })

  it('selects by search and by map, and asks when several areas match', async () => {
    const user = userEvent.setup()
    const { container } = renderPage()
    const search = await screen.findByLabelText('Stadt oder Landkreis')
    await user.type(search, 'mün{Enter}')
    expect(screen.getByText('2 Gebiete passen:')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'München, Ldkr.' }))
    expect(screen.getByRole('heading', { name: 'München, Ldkr.' })).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'Atlantis{Enter}')
    expect(screen.getByText(/Kein Gebiet gefunden/)).toBeInTheDocument()

    await user.click(container.querySelector('[data-id="32410001"]')!)
    expect(screen.getByRole('heading', { name: 'Hannover, Region- Stadt Hannover' })).toBeInTheDocument()
  })

  it('switches to houses, with the matching share of reported prices', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/nur für 71 % der Fläche/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Haus' }))
    expect(screen.getByText(/nur für 85 % der Fläche/)).toBeInTheDocument()
    expect(text(screen.getByRole('heading', { name: 'Kaiserslautern' }).parentElement!)).toContain('160.000 bis unter 180.000 €')
  })

  it('is available in English', async () => {
    renderPage(undefined, 'en')
    const heading = await screen.findByRole('heading', { name: 'Kaiserslautern' })
    expect(text(heading.parentElement!)).toContain('€304,000 to below €329,200')
  })

  it('carries the 2024 class forward with inflation only', async () => {
    const user = userEvent.setup()
    const { container } = renderPage()
    const table = await screen.findByRole('table', { name: 'Szenario mit Inflation' })
    const rows = () => within(table).getAllByRole('row').map((row) => text(row))
    expect(rows()).toEqual([
      'Jahrfür 80 m²',
      '2024 (Bericht)304.000 bis unter 329.200 €',
      'November 2026≈ 321.000 bis unter 347.000 €',
      '2030≈ 345.000 bis unter 373.000 €',
      '2050≈ 512.000 bis unter 555.000 €',
    ])
    const section = screen.getByRole('region', { name: 'Szenario mit Inflation' })
    expect(text(section)).toContain('Das ist keine Prognose.')
    expect(text(section)).toContain('(+5,5 %), danach mit angenommenen 2 % pro Jahr')
    expect(text(section)).toContain('neu gebaut')

    // An open class stays open.
    await user.click(container.querySelector('[data-id="91620000"]')!)
    expect(rows()[4]).toMatch(/^2050≈ ab 766\.000 €$/)

    await user.click(screen.getByRole('button', { name: 'Haus' }))
    expect(text(section)).not.toContain('neu gebaut')
    await user.clear(screen.getByLabelText('Wohnfläche'))
    expect(rows()[4]).toBe('2050–')
  })

  it('keeps the regional prices when the inflation data are missing', async () => {
    renderPage(undefined, 'en', () => Promise.reject(new DataSourceError('unavailable', 'down')))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kaiserslautern' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Inflation scenario' })).toBeInTheDocument()
  })

  it('offers a retry when the data cannot be loaded', async () => {
    const user = userEvent.setup()
    const load = vi.fn().mockRejectedValueOnce(new DataSourceError('network', 'offline')).mockResolvedValue(atlas)
    renderPage(load)
    await user.click(within(await screen.findByRole('alert')).getByRole('button'))
    expect(await screen.findByRole('heading', { name: 'Kaiserslautern' })).toBeInTheDocument()
  })
})
