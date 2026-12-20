import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import Footer from '../../src/components/Footer'
import { LicenceNote } from '../../src/components/SourceNotes'
import { DESTATIS_CPI_URL, LICENCE_PARTS } from '../../src/data/licences'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import type { Lang } from '../../src/i18n/translations'
import { berlinSnapshot } from './fixtures'

// Vitest runs from frontend/, so the repository root is its parent.
const repoFile = (path: string) => readFileSync(resolve(process.cwd(), '..', path), 'utf8')

function withLang(lang: Lang, ui: ReactElement) {
  return render(<I18nContext.Provider value={buildI18n(lang, () => {})}>{ui}</I18nContext.Provider>)
}

describe('licence data', () => {
  it('matches the licence and years of each row in apartment-prices.csv', () => {
    const [header, ...rows] = repoFile('data/public/berlin/apartment-prices.csv').trim().split(/\r?\n/)
    const columns = header.split(',')
    const yearAt = columns.indexOf('year')
    const licenceAt = columns.indexOf('license')
    const years = new Map<string, number[]>()
    for (const row of rows) {
      const cells = row.split(',')
      const id = cells[licenceAt]
      years.set(id, [...(years.get(id) ?? []), Number(cells[yearAt])])
    }
    const parts = LICENCE_PARTS['Datenlizenz Deutschland – Namensnennung 2.0 / Zero 2.0']
    expect(parts.map((p) => p.id)).toEqual([...years.keys()])
    for (const part of parts) {
      const ys = years.get(part.id)!
      expect(part.years).toBe(`${Math.min(...ys)}–${Math.max(...ys)}`)
    }
  })

  it('is keyed by the licence label the API sends', () => {
    for (const label of Object.keys(LICENCE_PARTS)) {
      expect(repoFile('immolens_market/benchmark.py')).toContain(`"license": "${label}"`)
    }
    expect(repoFile('immolens_market/inflation.py').replace(/"\s+"/g, '')).toContain(DESTATIS_CPI_URL)
  })
})

describe('source notes', () => {
  it('link both licences and say the data were recalculated (DE footer)', () => {
    withLang('de', <Footer market={berlinSnapshot()} />)
    expect(screen.getByRole('link', { name: 'dl-de/by-2-0' })).toHaveAttribute('href', 'https://www.govdata.de/dl-de/by-2-0')
    expect(screen.getByRole('link', { name: 'dl-de/zero-2-0' })).toHaveAttribute('href', 'https://www.govdata.de/dl-de/zero-2-0')
    expect(screen.getByRole('link', { name: 'Statistisches Bundesamt (Destatis)' })).toHaveAttribute('href', DESTATIS_CPI_URL)
    const note = screen.getByRole('link', { name: 'dl-de/by-2-0' }).closest('li')!
    expect(note).toHaveTextContent('Lizenz: dl-de/by-2-0 (Berichte 2019–2022), dl-de/zero-2-0 (2023–2025); eigene Berechnung')
    expect(screen.getByText(/Verbraucherpreisindex; eigene Berechnung/)).toBeInTheDocument()
  })

  it('reads "own calculation" in English', () => {
    const { container } = withLang('en', <LicenceNote license={berlinSnapshot().source.license} />)
    expect(container).toHaveTextContent('Licence: dl-de/by-2-0 (reports 2019–2022), dl-de/zero-2-0 (2023–2025); own calculation')
  })

  it('shows an unknown licence as plain text', () => {
    const { container } = withLang('de', <LicenceNote license="CC BY 4.0" />)
    expect(container).toHaveTextContent('Lizenz: CC BY 4.0; eigene Berechnung')
    expect(container.querySelector('a')).toBeNull()
  })
})
