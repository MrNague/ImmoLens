import { useCallback, useEffect, useMemo, useState } from 'react'
import Header, { TabBar } from './components/Header'
import Footer from './components/Footer'
import DataStatus from './components/DataStatus'
import Overview from './pages/Overview'
import Estimate from './pages/Estimate'
import Germany from './pages/Germany'
import History from './pages/History'
import { Imprint, Privacy } from './pages/Legal'
import Method from './pages/Method'
import MlDemo from './pages/MlDemo'
import { createEntry, exampleInput, loadHistory, saveHistory, sortByDate } from './data/history'
import type { HistoryEntry } from './data/history'
import type { EstimateResult, MarketSnapshot, PropertyInput } from './data/contract'
import { DataSourceError } from './data/contract'
import { MarketContext } from './data/source'
import { apiSource as source } from './data/sources/api'
import { navigate, pageFromHash } from './routes'
import type { PageId } from './routes'
import { I18nContext, buildI18n, initialLang, persistLang } from './i18n/context'
import type { Lang } from './i18n/translations'
import { applyTheme, initialTheme, persistTheme } from './theme'
import type { Theme } from './theme'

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
  const [lang, setLangState] = useState<Lang>(initialLang)
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const market = load.status === 'ready' ? load.market : null
  // Nothing is stored on the device until the visitor chooses a language or theme, or calculates a value.
  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    persistLang(next)
  }, [])
  const i18n = useMemo(() => buildI18n(lang, setLang, market?.currency), [lang, setLang, market?.currency])
  const marketData = useMemo(() => (market ? { market, source } : null), [market])

  useEffect(() => {
    document.documentElement.lang = lang
    if (page === 'germany' || page === 'mlDemo') document.title = `ImmoLens · ${i18n.t.nav[page]}`
    else if (page === 'imprint' || page === 'privacy') document.title = `ImmoLens · ${i18n.t.legal[page]}`
    else document.title = market ? 'ImmoLens · Berlin' : lang === 'de' ? 'ImmoLens – Immobilienwerte präzise schätzen' : 'ImmoLens – Precise property valuation'
  }, [lang, market, page, i18n])

  useEffect(() => applyTheme(theme), [theme])

  // Market snapshot first, then the history saved in this browser.
  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      try {
        const snapshot = await source.loadMarket(controller.signal)
        const entries = sortByDate(loadHistory() ?? [])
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

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash(window.location.hash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  function changeHistory(next: HistoryEntry[]) {
    setHistory(next)
    if (market) saveHistory(next)
  }

  function addEstimate(input: PropertyInput, result: EstimateResult, targetYear: number) {
    changeHistory([...(history ?? []), createEntry(input, result, undefined, targetYear)])
    setDraft(input)
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    persistTheme(next)
  }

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
      <Header page={page} theme={theme} onToggleTheme={toggleTheme} />
      <main id="main">
        {/* The legal pages and the ML demo need no market data, so they also work while the API is down. */}
        {page === 'imprint' ? (
          <Imprint />
        ) : page === 'privacy' ? (
          <Privacy />
        ) : page === 'mlDemo' ? (
          <MlDemo />
        ) : marketData ? (
          <MarketContext.Provider value={marketData}>
            {page === 'overview' && (
              <Overview latest={latest} onQuickEstimate={(area) => reuse({ ...(latest?.input ?? exampleInput(marketData.market)), area })} />
            )}
            {page === 'estimate' && (
              <Estimate key={draftKey} initialInput={draft ?? latest?.input ?? exampleInput(marketData.market)} onEstimate={addEstimate} />
            )}
            {page === 'germany' && <Germany />}
            {page === 'history' && <History entries={entries} onReuse={reuse} onClear={() => changeHistory([])} />}
            {page === 'method' && <Method />}
          </MarketContext.Provider>
        ) : (
          <DataStatus
            state={load.status === 'error' ? { error: load.code } : 'loading'}
            onRetry={() => {
              setLoad({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
          />
        )}
      </main>
      <Footer market={marketData?.market ?? null} />
      <TabBar page={page} />
    </I18nContext.Provider>
  )
}
