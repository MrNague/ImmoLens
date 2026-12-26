import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Footer from '../../src/components/Footer'
import { OPERATOR } from '../../src/data/operator'
import { I18nContext, buildI18n } from '../../src/i18n/context'
import { Imprint, Privacy } from '../../src/pages/Legal'
import { pageFromHash } from '../../src/routes'

describe('legal pages', () => {
  it('names the operator completely', () => {
    for (const [field, value] of Object.entries(OPERATOR)) expect(value.trim(), `OPERATOR.${field}`).not.toBe('')
    expect(OPERATOR.email).toMatch(/^\S+@\S+\.\S+$/)
  })

  it('has its own addresses', () => {
    expect(pageFromHash('#/impressum')).toBe('imprint')
    expect(pageFromHash('#/datenschutz')).toBe('privacy')
  })

  it.each([
    ['de', 'Impressum', 'Datenschutzerklärung'],
    ['en', 'Legal notice', 'Privacy notice'],
  ] as const)('is available in %s and linked in the footer before the data have loaded', (lang, imprint, privacy) => {
    render(
      <I18nContext.Provider value={buildI18n(lang, () => {})}>
        <Imprint />
        <Privacy />
        <Footer market={null} />
      </I18nContext.Provider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: imprint })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: privacy })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: imprint })).toHaveAttribute('href', '#/impressum')
    expect(screen.getByRole('link', { name: privacy })).toHaveAttribute('href', '#/datenschutz')
    expect(screen.getByText(/Data Privacy Framework/)).toBeInTheDocument()
  })
})
