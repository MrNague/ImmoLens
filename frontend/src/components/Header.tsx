import { useEffect, useState } from 'react'
import { IconClose, IconHome, IconMenu, IconMoon, IconSun } from './Icons'
import { PAGES } from '../routes'
import type { PageId } from '../routes'
import { useI18n } from '../i18n/context'
import type { Lang } from '../i18n/translations'
import type { Theme } from '../theme'

export function Logo() {
  return (
    <span className="brand">
      <IconHome size={24} className="brand__icon" />
      <span className="brand__text">
        Immo<span className="brand__accent">Lens</span>
      </span>
    </span>
  )
}

interface HeaderProps {
  page: PageId
  theme: Theme
  onToggleTheme: () => void
}

const LANGS: Lang[] = ['de', 'en']

export default function Header({ page, theme, onToggleTheme }: HeaderProps) {
  const { t, lang, setLang } = useI18n()
  // Menu state is tied to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<PageId | null>(null)
  const open = openOn === page

  // Any navigation (links, back button, typed URL) closes the menu.
  useEffect(() => {
    const close = () => setOpenOn(null)
    window.addEventListener('hashchange', close)
    return () => window.removeEventListener('hashchange', close)
  }, [])

  return (
    <header className="topbar">
      <div className="container topbar__inner">
        <a href="#/uebersicht" className="brand-link" aria-label={t.homeAria}>
          <Logo />
        </a>

        <nav className="nav" aria-label={t.mainNav}>
          {PAGES.map((p) => (
            <a key={p.id} href={`#/${p.slug}`} className="nav__link" aria-current={p.id === page ? 'page' : undefined}>
              {t.nav[p.id]}
            </a>
          ))}
        </nav>

        <div className="topbar__tools">
          <div className="lang-switch" role="group" aria-label={t.language}>
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                className="lang-switch__btn"
                aria-pressed={lang === l}
                lang={l}
                onClick={() => setLang(l)}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.themeToLight : t.themeToDark}
            title={theme === 'dark' ? t.themeToLight : t.themeToDark}
          >
            {theme === 'dark' ? <IconSun size={20} /> : <IconMoon size={20} />}
          </button>

          {page !== 'estimate' && (
            <a className="btn btn--primary topbar__cta" href="#/schaetzung">
              {t.startValuation}
            </a>
          )}

          <button
            type="button"
            className="menu-btn"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? t.menuClose : t.menuOpen}
            onClick={() => setOpenOn(open ? null : page)}
          >
            {open ? <IconClose size={26} /> : <IconMenu size={26} />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" className="mobile-nav" aria-label={t.mainNav}>
          <div className="container">
            {PAGES.map((p) => (
              <a
                key={p.id}
                href={`#/${p.slug}`}
                className="mobile-nav__link"
                aria-current={p.id === page ? 'page' : undefined}
                onClick={() => setOpenOn(null)}
              >
                {t.nav[p.id]}
              </a>
            ))}
          </div>
        </nav>
      )}
    </header>
  )
}
