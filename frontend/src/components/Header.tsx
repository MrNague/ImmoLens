import Logo from './Logo'
import { IconMoon, IconSun } from './Icons'
import { PAGES } from '../routes'
import type { PageId } from '../routes'
import { useI18n } from '../i18n/context'
import type { Lang } from '../i18n/translations'
import type { Theme } from '../theme'

export const REPO_URL = 'https://github.com/MrNague/ImmoLens'

interface HeaderProps {
  page: PageId
  theme: Theme
  onToggleTheme: () => void
}

const LANGS: Lang[] = ['de', 'en']

/**
 * Glass bar over the photo heroes. On small screens the page links move to the
 * tab bar at the bottom (see TabBar); only one of the two navigations is visible.
 */
export default function Header({ page, theme, onToggleTheme }: HeaderProps) {
  const { t, lang, setLang } = useI18n()
  const themeLabel = theme === 'dark' ? t.themeToLight : t.themeToDark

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
          <div className="seg" role="group" aria-label={t.language}>
            {LANGS.map((l) => (
              <button key={l} type="button" className="seg__btn" aria-pressed={lang === l} lang={l} onClick={() => setLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel}>
            {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
          </button>
        </div>
      </div>
    </header>
  )
}

/** Bottom navigation on phones. */
export function TabBar({ page }: { page: PageId }) {
  const { t } = useI18n()
  return (
    <nav className="tabbar" aria-label={t.mainNav}>
      {PAGES.map((p) => (
        <a key={p.id} href={`#/${p.slug}`} className="tabbar__link" aria-current={p.id === page ? 'page' : undefined}>
          {t.nav[p.id]}
        </a>
      ))}
    </nav>
  )
}
