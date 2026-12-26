export type PageId = 'overview' | 'estimate' | 'germany' | 'history' | 'method'

/** Labels come from the translations (t.nav[id]). */
export const PAGES: { id: PageId; slug: string }[] = [
  { id: 'overview', slug: 'uebersicht' },
  { id: 'estimate', slug: 'schaetzung' },
  { id: 'germany', slug: 'deutschland' },
  { id: 'history', slug: 'verlauf' },
  { id: 'method', slug: 'methodik' },
]

export function pageFromHash(hash: string): PageId {
  const slug = hash.replace(/^#\/?/, '')
  return PAGES.find((p) => p.slug === slug)?.id ?? 'overview'
}

export function navigate(page: PageId): void {
  const slug = PAGES.find((p) => p.id === page)?.slug ?? 'uebersicht'
  window.location.hash = `#/${slug}`
}
