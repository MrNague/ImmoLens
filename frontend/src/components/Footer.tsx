import { useRef } from 'react'
import { REPO_URL } from './Header'
import { LEGAL_PAGES, PAGES } from '../routes'
import { PHOTOS, photoSrc } from '../data/photos'
import { periodEnd } from '../data/market'
import { useI18n } from '../i18n/context'
import { DestatisNote, LicenceNote } from './SourceNotes'
import type { MarketSnapshot } from '../data/contract'

const PORTFOLIO_URL = 'https://portfolio.naguepc.de'
const YEAR = new Date().getFullYear()

function backToTop() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  // Keyboard users continue from the top of the page, not from the footer.
  document.querySelector<HTMLElement>('.topbar a')?.focus({ preventScroll: true })
}

/** `market` is null until the snapshot has loaded. */
export default function Footer({ market }: { market: MarketSnapshot | null }) {
  const { t, f } = useI18n()
  const synthetic = market?.dataMode === 'synthetic'
  const photos = Object.values(PHOTOS)
  const creditsRef = useRef<HTMLDialogElement>(null)

  return (
    <footer className="footer on-photo">
      <div className="container footer__inner">
        <div className="footer__top">
          <div className="footer__brand">
            <a href="#/uebersicht" className="footer__badge" aria-label={t.homeAria}>
              <img
                src="/brand/immolens-badge-192.webp"
                srcSet="/brand/immolens-badge-192.webp 1x, /brand/immolens-badge-384.webp 2x"
                width={96}
                height={96}
                alt=""
                loading="lazy"
                decoding="async"
              />
            </a>
            <p className="footer__tagline">{t.footer.tagline}</p>
            {market && (
              <ul className="footer__chips">
                {market.benchmark && <li className="footer__chip footer__chip--live">{t.footer.pilot}</li>}
                <li className="footer__chip">{t.footer.dataAsOf(f.monthYear(periodEnd(market)))}</li>
              </ul>
            )}
          </div>

          <nav className="footer__cols" aria-label={t.footer.navAria}>
            <div className="footer__col">
              <h2 className="footer__heading">{t.footer.pagesTitle}</h2>
              <ul>
                {PAGES.map((p) => (
                  <li key={p.id}>
                    <a href={`#/${p.slug}`}>{t.nav[p.id]}</a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="footer__col">
              <h2 className="footer__heading">{t.footer.projectTitle}</h2>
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
                {LEGAL_PAGES.map((p) => (
                  <li key={p.id}>
                    <a href={`#/${p.slug}`}>{t.legal[p.id]}</a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="footer__col">
              <h2 className="footer__heading">{t.footer.dataTitle}</h2>
              <ul>
                {market && synthetic && <li>{t.footer.synthetic}</li>}
                {market && !synthetic && (
                  <>
                    <li>{market.source.url ? <a href={market.source.url}>{market.source.name}</a> : market.source.name}</li>
                    <li className="footer__muted">
                      <LicenceNote license={market.source.license} />
                    </li>
                    <li>
                      <DestatisNote />
                    </li>
                  </>
                )}
                <li>
                  <a href="#/methodik">{t.footer.methodLink}</a>
                </li>
                <li>
                  <button type="button" className="footer__link-btn" aria-haspopup="dialog" onClick={() => creditsRef.current?.showModal()}>
                    {t.footer.creditsTitle}
                  </button>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="footer__bottom">
          <p>© {YEAR} ImmoLens · Pascal Nague</p>
          <p className="footer__disclaimer">{t.disclaimer}</p>
          <button type="button" className="footer__to-top" onClick={backToTop}>
            {t.footer.toTop}
            <span aria-hidden="true">↑</span>
          </button>
        </div>
      </div>

      <dialog
        ref={creditsRef}
        className="credits-dialog"
        aria-labelledby="credits-title"
        onClick={(e) => {
          // A click on the backdrop (the dialog element itself) closes it.
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
      >
        <div className="credits-dialog__body">
          <div className="credits-dialog__head">
            <h2 id="credits-title">{t.footer.creditsTitle}</h2>
            <form method="dialog">
              <button type="submit" className="icon-btn credits-dialog__close" aria-label={t.footer.close}>
                <span aria-hidden="true">×</span>
              </button>
            </form>
          </div>
          <p className="credits-dialog__intro">{t.footer.creditsIntro}</p>
          <ul className="credits-dialog__list">
            {photos.map((photo) => (
              <li key={photo.id}>
                <img src={photoSrc(photo, 960)} alt="" width={88} height={58} loading="lazy" decoding="async" />
                <div>
                  <p className="credits-dialog__city">{photo.city}</p>
                  <p>
                    <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                      {photo.author}
                    </a>
                    {' · '}
                    <a href={photo.licenseUrl} target="_blank" rel="noreferrer">
                      {photo.license}
                    </a>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </footer>
  )
}
