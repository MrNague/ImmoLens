/** Pages in the main navigation. */
export type NavPageId = 'overview' | 'estimate' | 'germany' | 'history' | 'method' | 'mlDemo'
/** Legal pages, linked in the footer only. */
export type LegalPageId = 'imprint' | 'privacy'
export type PageId = NavPageId | LegalPageId

/** Labels come from the translations (t.nav[id]). */
export const PAGES: { id: NavPageId; slug: string }[] = [
  { id: 'overview', slug: 'uebersicht' },
  { id: 'estimate', slug: 'schaetzung' },
  { id: 'germany', slug: 'deutschland' },
  { id: 'history', slug: 'verlauf' },
  { id: 'method', slug: 'methodik' },
  { id: 'mlDemo', slug: 'ml-demo' },
]

/** Labels come from the translations (t.legal[id]). */
export const LEGAL_PAGES: { id: LegalPageId; slug: string }[] = [
  { id: 'imprint', slug: 'impressum' },
  { id: 'privacy', slug: 'datenschutz' },
]

const ALL_PAGES: { id: PageId; slug: string }[] = [...PAGES, ...LEGAL_PAGES]

export function pageFromHash(hash: string): PageId {
  const slug = hash.replace(/^#\/?/, '')
  return ALL_PAGES.find((p) => p.slug === slug)?.id ?? 'overview'
}

export function navigate(page: PageId): void {
  const slug = ALL_PAGES.find((p) => p.id === page)?.slug ?? 'uebersicht'
  window.location.hash = `#/${slug}`
}
