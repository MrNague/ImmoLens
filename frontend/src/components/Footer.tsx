import { Logo, REPO_URL } from './Header'
import { IconInfo } from './Icons'
import { PAGES } from '../routes'
import { useI18n } from '../i18n/context'

const PORTFOLIO_URL = 'https://portfolio.naguepc.de'
const YEAR = new Date().getFullYear()

export default function Footer() {
  const { t } = useI18n()

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div className="footer__brand">
            <a href="#/uebersicht" className="brand-link" aria-label={t.homeAria}>
              <Logo />
            </a>
            <p className="footer__tagline">{t.footer.tagline}</p>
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

          <div className="footer__col">
            <p className="footer__heading">{t.footer.project}</p>
            <ul>
              <li>
                <a href={REPO_URL} target="_blank" rel="noreferrer">
                  {t.footer.repo}
                </a>
              </li>
              <li>
                <a href={PORTFOLIO_URL} target="_blank" rel="noreferrer">
                  {t.footer.portfolio}
                </a>
              </li>
              <li>
                <a href="#/methodik">{t.footer.dataMethod}</a>
              </li>
            </ul>
          </div>

          <div className="footer__col footer__note">
            <p className="footer__heading">
              <IconInfo size={18} /> {t.footer.note}
            </p>
            <p>{t.footer.noteText}</p>
          </div>
        </div>

        <div className="footer__bottom">
          <span>© {YEAR} ImmoLens · Pascal Nague</span>
          <span>React · TypeScript · Vite</span>
        </div>
      </div>
    </footer>
  )
}
