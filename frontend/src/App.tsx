import { useCallback, useEffect, useMemo, useState } from 'react'
import Header from './components/Header'
import Footer from './components/Footer'
import DataStatus from './components/DataStatus'
import Overview from './pages/Overview'
import Estimate from './pages/Estimate'
import History from './pages/History'
import Method from './pages/Method'
import { createEntry, exampleInput, loadHistory, saveHistory, seedHistory, sortByDate } from './data/history'
import type { HistoryEntry } from './data/history'
import type { EstimateResult, MarketSnapshot, PropertyInput } from './data/contract'
import { DataSourceError } from './data/contract'
import { MarketContext, createDataSource } from './data/source'
import { navigate, pageFromHash } from './routes'
import type { PageId } from './routes'
import { I18nContext, buildI18n, initialLang, persistLang } from './i18n/context'
import type { Lang } from './i18n/translations'
import { applyTheme, initialTheme } from './theme'
import type { Theme } from './theme'

const source = createDataSource()

type Load =
  | { status: 'loading' }
  | { status: 'error'; code: DataSourceError['code'] }
  | { status: 'ready'; market: MarketSnapshot }

export default function App() {
  const [page, setPage] = useState<PageId>(() => pageFromHash(window.location.hash))
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [history, setHistory] = useState<HistoryEntry[] | null>(null)
  const [draft, setDraft] = useState<PropertyInput | null>(null)
  const [draftKey, setDraftKey] = useState(0)
  const [lang, setLang] = useState<Lang>(initialLang)
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const market = load.status === 'ready' ? load.market : null
  const i18n = useMemo(() => buildI18n(lang, setLang, market?.currency), [lang, market?.currency])
  const marketData = useMemo(() => (market ? { market, source } : null), [market])

  useEffect(() => {
    persistLang(lang)
    document.documentElement.lang = lang
    document.title = market?.benchmark ? 'ImmoLens · Berlin' : lang === 'de' ? 'ImmoLens – Immobilienwerte präzise schätzen' : 'ImmoLens – Precise property valuation'
  }, [lang, market])

  useEffect(() => applyTheme(theme), [theme])

  // Market snapshot first, then the history (seeded with example estimates on first visit).
  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      try {
        const snapshot = await source.loadMarket(controller.signal)
        const stored = loadHistory(source.kind, snapshot)
        const entries = sortByDate(stored ?? (await seedHistory(source, snapshot)))
        if (controller.signal.aborted) return
        setHistory(entries)
        setLoad({ status: 'ready', market: snapshot })
      } catch (error) {
        if (controller.signal.aborted) return
        setLoad({ status: 'error', code: error instanceof DataSourceError ? error.code : 'network' })
      }
    })()
    return () => controller.abort()
  }, [attempt])

  // Spotlight of the hover boxes follows the cursor (CSS reads --mx / --my).
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const card = (event.target as Element | null)?.closest?.<HTMLElement>('.card')
      if (!card) return
      const rect = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${event.clientX - rect.left}px`)
      card.style.setProperty('--my', `${event.clientY - rect.top}px`)
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    return () => document.removeEventListener('pointermove', onMove)
  }, [])

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash(window.location.hash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (history && market) saveHistory(source.kind, market, history)
  }, [history, market])

  const addEstimate = useCallback((input: PropertyInput, result: EstimateResult) => {
    setHistory((h) => [...(h ?? []), createEntry(input, result)])
    setDraft(input)
  }, [])

  function reuse(input: PropertyInput) {
    setDraft(input)
    setDraftKey((k) => k + 1)
    navigate('estimate')
  }

  const entries = history ?? []
  const latest = entries[entries.length - 1]

  return (
    <I18nContext.Provider value={i18n}>
      <a className="skip-link" href="#main">
        {i18n.t.skipLink}
      </a>
      <Header page={page} theme={theme} onToggleTheme={() => setTheme((v) => (v === 'dark' ? 'light' : 'dark'))} />
      <main id="main">
        {marketData ? (
          <MarketContext.Provider value={marketData}>
            {page === 'overview' && <Overview latest={latest} />}
            {page === 'estimate' && (
              <Estimate key={draftKey} initialInput={draft ?? latest?.input ?? exampleInput(marketData.market)} onEstimate={addEstimate} />
            )}
            {page === 'history' && <History entries={entries} onReuse={reuse} />}
            {page === 'method' && <Method />}
          </MarketContext.Provider>
        ) : (
          <DataStatus
            state={load.status === 'error' ? { error: load.code } : 'loading'}
            sourceKind={source.kind}
            onRetry={() => {
              setLoad({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
          />
        )}
      </main>
      <Footer market={marketData?.market ?? null} />
    </I18nContext.Provider>
  )
}
