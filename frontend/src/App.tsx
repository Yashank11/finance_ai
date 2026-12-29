import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { go, href, useRoute, type ViewId } from './route'
import type { CaseFile, Testimony } from './types'
import { About, Caption, Footer, Masthead, Tabs } from './components/chrome'
import { useTheme } from './theme'
import { ErrorNote, Loading } from './components/paper'
import FileTestimony from './components/FileTestimony'
import Boundary from './components/Boundary'
import Docket from './views/Docket'
import BriefView from './views/Brief'
import Numbers from './views/Numbers'
import Seismograph from './views/Seismograph'
import ForensicsView from './views/Forensics'
import TestimonyView from './views/Testimony'
import Tells from './views/Tells'
import Cross from './views/Cross'
import LedgerView from './views/Ledger'
import Lineup from './views/Lineup'
import Scenarios from './views/Scenarios'
import Ask from './views/Ask'

export interface CaseProps {
  c: CaseFile
  tm: Testimony | null
  ticker: string
  params: URLSearchParams
  openFile: () => void
  reload: () => void
}

function CaseShell({ ticker, view, params }: { ticker: string; view: ViewId; params: URLSearchParams }) {
  const [c, setC] = useState<CaseFile | null>(null)
  const [tm, setTm] = useState<Testimony | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [filing, setFiling] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let live = true
    api.case(ticker).then(
      (d) => {
        if (!live) return
        setC(d)
        document.title = `${d.profile.name} — Tell`
        if (d.calls.length) api.testimony(ticker).then((t) => live && setTm(t), () => live && setTm(null))
        else setTm(null)
      },
      (e) => live && setErr((e as Error).message),
    )
    return () => {
      live = false
    }
  }, [ticker, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  const toggleWatch = async () => {
    if (!c) return
    if (c.watched) await api.unwatch(c.ticker)
    else await api.watch(c.ticker, c.profile.name)
    setC({ ...c, watched: !c.watched })
  }

  if (err)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <ErrorNote>{err}</ErrorNote>
        <a href="#/" className="mt-4 inline-block font-mono text-sm underline">
          ← back to the docket
        </a>
      </div>
    )
  if (!c || c.ticker !== ticker)
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Loading>Subpoenaing {ticker} — fetching Yahoo Finance statements, prices and the earnings calendar…</Loading>
      </div>
    )

  const props: CaseProps = { c, tm, ticker, params, openFile: () => setFiling(true), reload }
  const last = c.calls[c.calls.length - 1]
  const counts: Partial<Record<ViewId, string>> = {
    testimony: c.calls.length ? String(c.calls.length) : '',
    cross: last ? `${c.calls.reduce((a, x) => a + x.cross.n, 0)}` : '',
    ledger: c.ledger ? String(Object.values(c.ledger.counts).reduce((a, b) => a + b, 0)) : '',
  }
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6">
      <Caption c={c} onWatch={toggleWatch} />
      <div className="mt-6">
        <Tabs ticker={ticker} view={view} counts={counts} />
      </div>
      <main className="mt-6" key={view}>
        <Boundary label={view}>
          {view === 'brief' && <BriefView {...props} />}
          {view === 'numbers' && <Numbers {...props} />}
          {view === 'seismograph' && <Seismograph {...props} />}
          {view === 'forensics' && <ForensicsView {...props} />}
          {view === 'testimony' && <TestimonyView {...props} />}
          {view === 'tells' && <Tells {...props} />}
          {view === 'cross' && <Cross {...props} />}
          {view === 'ledger' && <LedgerView {...props} />}
          {view === 'lineup' && <Lineup {...props} />}
          {view === 'scenarios' && <Scenarios {...props} />}
          {view === 'ask' && <Ask {...props} />}
        </Boundary>
      </main>
      {filing && (
        <FileTestimony
          c={c}
          onClose={() => setFiling(false)}
          onFiled={(id) => {
            setFiling(false)
            reload()
            go(href(ticker, 'testimony', { t: id }))
          }}
        />
      )}
    </div>
  )
}

export default function App() {
  const route = useRoute()
  const [dark, toggle] = useTheme()
  const [about, setAbout] = useState(false)
  useEffect(() => {
    if (!route.ticker) document.title = 'Tell — cross-examine the earnings call'
    window.scrollTo({ top: 0 })
  }, [route.ticker, route.view])
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-sheet focus:px-2 focus:py-1">
        Skip to content
      </a>
      <Masthead dark={dark} toggle={toggle} onAbout={() => setAbout(true)} inCase={!!route.ticker} />
      <div id="main" className="flex-1">
        {route.ticker ? <CaseShell key={route.ticker} ticker={route.ticker} view={route.view} params={route.params} /> : <Docket />}
      </div>
      <Footer />
      {about && <About onClose={() => setAbout(false)} />}
    </div>
  )
}
