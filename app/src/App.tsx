import { useCallback, useEffect, useState } from 'react'
import type { AppState } from './types'
import { createInitialState, loadState, saveState, sponsorSpent } from './lib/store'
import ChallengePage from './pages/ChallengePage'
import AllocationPage from './pages/AllocationPage'
import LedgerPage from './pages/LedgerPage'
import ToolkitPage from './pages/ToolkitPage'
import SponsorPage from './pages/SponsorPage'
import { rm } from './components/ui'

type Route = 'challenge' | 'allocation' | 'ledger' | 'toolkit' | 'sponsor'

const NAV: { id: Route; label: string; icon: string }[] = [
  { id: 'challenge', label: 'Daily Challenge', icon: '📸' },
  { id: 'allocation', label: 'Care Burden', icon: '⚖️' },
  { id: 'ledger', label: 'Public Ledger', icon: '📒' },
  { id: 'toolkit', label: 'Rescuer Toolkit', icon: '🧰' },
  { id: 'sponsor', label: 'Sponsor & Costs', icon: '📊' },
]

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '') as Route
  return NAV.some((n) => n.id === h) ? h : 'challenge'
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [route, setRoute] = useState<Route>(readRoute)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const saved = loadState()
    if (saved) setState(saved)
    else void createInitialState().then(setState)
  }, [])

  const commit = useCallback((s: AppState) => {
    setState(s)
    saveState(s)
  }, [])

  const reset = useCallback(async () => {
    const fresh = await createInitialState()
    commit(fresh)
  }, [commit])

  if (!state) {
    return <div className="flex min-h-screen items-center justify-center text-stone-500">Loading FurPledge…</div>
  }

  const spent = sponsorSpent(state.ledger)

  return (
    <div className="min-h-screen">
      <div className="bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
        Competition prototype for Kaggle “PetFinder.my – AI Fur Good”. Not an official PetFinder.my service. All pets, rescuers, sponsors and payments are{' '}
        <strong>Synthetic Demo Data / Simulated Transactions</strong>. Photos are analysed locally in your browser.
      </div>
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <a href="#/challenge" className="flex items-center gap-2">
            <img src="./favicon.svg" alt="" className="h-9 w-9" />
            <div>
              <p className="text-lg font-extrabold leading-none tracking-tight text-teal-800">FurPledge</p>
              <p className="text-[11px] text-stone-500">毛孩守护约定 · daily pledges for overlooked rescues</p>
            </div>
          </a>
          <div className="hidden items-center gap-4 text-xs text-stone-600 md:flex">
            <span>
              🔥 Streak <strong>{state.user.streak}</strong>
            </span>
            <span>
              Sponsor funded <strong>{rm(spent)}</strong>
            </span>
            <span>
              Ledger <strong>{state.ledger.length}</strong> entries
            </span>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2" aria-label="Main">
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#/${n.id}`}
              className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition ${route === n.id ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              aria-current={route === n.id ? 'page' : undefined}
            >
              <span aria-hidden>{n.icon}</span> {n.label}
            </a>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {route === 'challenge' && <ChallengePage state={state} commit={commit} />}
        {route === 'allocation' && <AllocationPage state={state} commit={commit} />}
        {route === 'ledger' && <LedgerPage state={state} commit={commit} reset={reset} />}
        {route === 'toolkit' && <ToolkitPage state={state} />}
        {route === 'sponsor' && <SponsorPage state={state} commit={commit} />}
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-8 pt-4 text-xs leading-relaxed text-stone-500">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
          <p>
            FurPledge v2 · Static app, no backend, no paid APIs · State is stored in this browser (localStorage). MIT licensed code.
          </p>
          <button
            type="button"
            className="btn btn-secondary px-3 py-1.5 text-xs"
            onClick={() => {
              if (window.confirm('Reset all demo data in this browser?')) void reset()
            }}
          >
            Reset demo data
          </button>
        </div>
      </footer>
    </div>
  )
}
