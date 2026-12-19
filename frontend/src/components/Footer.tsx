import Logo from './Logo'
import { REPO_URL } from './Header'
import { PAGES } from '../routes'
import { PHOTOS } from '../data/photos'
import { useI18n } from '../i18n/context'
import type { MarketSnapshot } from '../data/contract'

const PORTFOLIO_URL = 'https://portfolio.naguepc.de'
const YEAR = new Date().getFullYear()

/** `market` is null until the snapshot has loaded. */
export default function Footer({ market }: { market: MarketSnapshot | null }) {
  const { t } = useI18n()
  const synthetic = market?.dataMode === 'synthetic'
  const photos = Object.values(PHOTOS)

  return (
    <footer className="footer on-photo">
      <div className="container footer__inner">
        <div className="footer__brand">
          <a href="#/uebersicht" className="brand-link" aria-label={t.homeAria}>
            <Logo />
          </a>
          <p>{t.footer.tagline}</p>
        </div>

        <nav className="footer__nav" aria-label={t.footer.navAria}>
          {PAGES.map((p) => (
            <a key={p.id} href={`#/${p.slug}`}>
              {t.nav[p.id]}
            </a>
          ))}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            {t.footer.repo}
          </a>
          <a href={PORTFOLIO_URL} target="_blank" rel="noreferrer">
            {t.footer.portfolio}
          </a>
        </nav>

        <div className="footer__legal">
          <p>
            {t.disclaimer}{' '}
            {market && (synthetic ? t.footer.synthetic : <>{t.footer.data(market.source.name)}; {t.footer.inflation}.</>)}
          </p>
          <p>
            {t.footer.photos}{' '}
            {photos.map((photo, i) => (
              <span key={photo.id}>
                <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                  {photo.city}, {photo.author}
                </a>{' '}
                (<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>){i < photos.length - 1 ? '; ' : '.'}
              </span>
            ))}
          </p>
          <p>© {YEAR} ImmoLens · Pascal Nague</p>
        </div>
      </div>
    </footer>
  )
}
