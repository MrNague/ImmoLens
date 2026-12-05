import { Logo } from './Header'
import { PAGES } from '../routes'
import { regionLabel, useI18n } from '../i18n/context'
import type { MarketSnapshot } from '../data/contract'

const YEAR = new Date().getFullYear()

/** `market` is null until the snapshot has loaded (the note then keeps the synthetic text). */
export default function Footer({ market }: { market: MarketSnapshot | null }) {
  const { t } = useI18n()
  const publicData = market !== null && market.dataMode !== 'synthetic'

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div className="footer__brand">
            <a href="#/uebersicht" className="brand-link" aria-label={t.homeAria}>
              <Logo />
            </a>
            <p className="footer__tagline">{publicData ? t.footer.taglinePublic : t.footer.tagline}</p>
          </div>

          <nav className="footer__col" aria-label={t.footer.navAria}>
            <p className="footer__heading">{t.footer.navigation}</p>
            <ul>
              {PAGES.map((p) => (
                <li key={p.id}>
                  <a href={`#/${p.slug}`}>{t.nav[p.id]}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="footer__col footer__note">
            <p className="footer__heading">{t.footer.note}</p>
            <p>{publicData ? t.footer.noteTextPublic(regionLabel(market.national.name, t)) : t.footer.noteText}</p>
          </div>
        </div>

        <div className="footer__bottom">
          <span>© {YEAR} ImmoLens</span>
        </div>
      </div>
    </footer>
  )
}
