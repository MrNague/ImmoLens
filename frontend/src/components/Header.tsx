import { useEffect, useState } from 'react'
import { IconBars, IconClose, IconHome, IconMenu, IconMoon, IconSun } from './Icons'
import { PAGES } from '../routes'
import type { PageId } from '../routes'
import { useI18n } from '../i18n/context'
import type { Lang } from '../i18n/translations'
import type { Theme } from '../theme'

export const REPO_URL = 'https://github.com/MrNague/ImmoLens'

export function Logo() {
  return (
    <span className="brand">
      <IconHome size={30} className="brand__icon" />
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
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className={`topbar${scrolled || open ? ' topbar--solid' : ''}`}>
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

          <a className="btn btn--primary btn--pill topbar__cta" href={REPO_URL} target="_blank" rel="noreferrer">
            <IconBars size={18} />
            {t.project}
          </a>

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
              <a key={p.id} href={`#/${p.slug}`} className="mobile-nav__link" aria-current={p.id === page ? 'page' : undefined}>
                {t.nav[p.id]}
              </a>
            ))}
            <a className="mobile-nav__link mobile-nav__link--muted" href={REPO_URL} target="_blank" rel="noreferrer">
              {t.projectOnGithub}
            </a>
          </div>
        </nav>
      )}
    </header>
  )
}
