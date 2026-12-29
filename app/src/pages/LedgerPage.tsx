import { useMemo, useState } from 'react'
import { KIND_LABEL, verifyChain, type VerifyResult } from '../lib/ledger'
import { petFunded } from '../lib/store'
import type { AppState, LedgerEntry, LedgerKind } from '../types'
import { Badge, PetAvatar, Progress, SectionTitle, SyntheticBadge, download, fmtTime, rm } from '../components/ui'

interface Props {
  state: AppState
  commit: (s: AppState) => void
  reset: () => Promise<void>
}

const KIND_TONE: Record<LedgerKind, 'stone' | 'teal' | 'amber' | 'rose' | 'violet' | 'sky'> = {
  genesis: 'stone',
  sponsor_pool: 'sky',
  allocation: 'teal',
  micro_donation: 'amber',
  budget_overflow: 'violet',
}

export default function LedgerPage({ state, commit, reset }: Props) {
  const [filter, setFilter] = useState<'all' | LedgerKind>('all')
  const [verify, setVerify] = useState<VerifyResult | null>(null)
  const [tampered, setTampered] = useState(false)
  const [limit, setLimit] = useState(30)

  const entries = useMemo(() => [...state.ledger].reverse(), [state.ledger])
  const filtered = filter === 'all' ? entries : entries.filter((e) => e.kind === filter)
  const shown = filtered.slice(0, limit)

  const sponsorIn = state.ledger.filter((e) => e.kind === 'sponsor_pool').reduce((s, e) => s + e.amount, 0)
  const allocated = state.ledger.filter((e) => e.kind === 'allocation').reduce((s, e) => s + e.amount, 0)
  const micro = state.ledger.filter((e) => e.kind === 'micro_donation').reduce((s, e) => s + e.amount, 0)

  const runVerify = async () => setVerify(await verifyChain(state.ledger))

  const tamper = () => {
    const idx = [...state.ledger].reverse().find((e) => e.amount > 0)?.index
    if (idx === undefined) return
    const ledger = state.ledger.map((e) => (e.index === idx ? { ...e, amount: Math.round((e.amount + 10) * 100) / 100 } : e))
    commit({ ...state, ledger })
    setTampered(true)
    setVerify(null)
  }

  return (
    <div>
      <SectionTitle
        eyebrow="Itemized public ledger"
        title="Every ringgit, from sponsor to specific care item, on a hash chain."
        desc="Brand contributions triggered by verified check-ins and optional directed micro-donations are appended to a SHA-256 hash chain stored in this browser. Anyone can recompute the chain to confirm nothing was edited."
      />

      <div className="mb-5 flex flex-wrap gap-2">
        <SyntheticBadge />
        <Badge tone="sky">Sponsor pool in {rm(sponsorIn)}</Badge>
        <Badge tone="teal">Allocated {rm(allocated)}</Badge>
        <Badge tone="amber">Micro-donations {rm(micro)}</Badge>
        <Badge>{state.ledger.length} entries</Badge>
      </div>

      <div className="card mb-5 p-4">
        <p className="label">Money flow</p>
        <div className="grid gap-2 text-sm md:grid-cols-4">
          {['Brand sponsor / donor', 'Allocation rule (care-burden weight or donor choice)', 'Specific pet & care item', 'Remaining gap per item'].map((s, i) => (
            <div key={s} className="flex items-center gap-2 rounded-xl bg-stone-50 px-3 py-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">{i + 1}</span>
              <span className="text-stone-700">{s}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 p-4">
            <h3 className="font-bold">Ledger entries (newest first)</h3>
            <select className="input w-auto py-1.5 text-xs" value={filter} onChange={(e) => setFilter(e.target.value as 'all' | LedgerKind)}>
              <option value="all">All types</option>
              <option value="sponsor_pool">Brand sponsor → pool</option>
              <option value="allocation">Pool → pet item</option>
              <option value="micro_donation">Donor → pet item</option>
            </select>
          </div>
          <ul className="divide-y divide-stone-100">
            {shown.map((e) => (
              <LedgerRow key={e.index} e={e} broken={verify?.brokenAt === e.index} />
            ))}
          </ul>
          {filtered.length > limit && (
            <div className="border-t border-stone-100 p-3 text-center">
              <button type="button" className="btn btn-secondary px-3 py-1.5 text-xs" onClick={() => setLimit((l) => l + 40)}>
                Show more ({filtered.length - limit} older entries)
              </button>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="card p-4">
            <h3 className="font-bold">Integrity</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => void runVerify()}>
                Verify hash chain
              </button>
              <button type="button" className="btn btn-secondary" onClick={tamper} disabled={tampered}>
                Demo: tamper one amount (+RM 10)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  void reset().then(() => {
                    setTampered(false)
                    setVerify(null)
                  })
                }}
              >
                Reset demo data
              </button>
            </div>
            {verify && (
              <p className={`mt-3 rounded-xl p-3 text-sm ${verify.ok ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}`}>
                {verify.ok ? '✓ ' : '✗ '}
                {verify.message}
              </p>
            )}
            {tampered && !verify && <p className="mt-3 text-xs text-stone-500">One entry was altered. Click “Verify hash chain” to see the check fail, then reset.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary px-3 py-1.5 text-xs" onClick={() => download('furpledge-ledger.json', JSON.stringify(state.ledger, null, 2))}>
                Export ledger JSON
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-stone-500">
              Each hash covers the entry content and the previous hash. In this static demo the chain lives in localStorage; a production deployment would publish the chain head so edits are detectable by third parties.
            </p>
          </div>

          <div className="card p-4">
            <h3 className="font-bold">Remaining gaps by pet</h3>
            <ul className="mt-3 space-y-3">
              {state.pets.map((p) => {
                const target = p.needs.reduce((s, n) => s + n.target, 0)
                const funded = petFunded(p)
                return (
                  <li key={p.id}>
                    <div className="flex items-center gap-2">
                      <PetAvatar pet={p} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold">{p.name}</span>
                          <span className="tabular-nums text-stone-500">
                            {rm(funded)} / {rm(target)} · gap {rm(Math.max(0, target - funded))}
                          </span>
                        </div>
                        <div className="mt-1">
                          <Progress value={funded} max={target} />
                        </div>
                      </div>
                    </div>
                    <ul className="ml-10 mt-1 space-y-0.5 text-[11px] text-stone-500">
                      {p.needs.map((n) => (
                        <li key={n.id} className="flex justify-between">
                          <span>{n.label}</span>
                          <span className="tabular-nums">
                            {rm(n.funded)} / {rm(n.target)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

function LedgerRow({ e, broken }: { e: LedgerEntry; broken: boolean }) {
  return (
    <li className={`p-4 ${broken ? 'bg-rose-50' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-stone-400">#{e.index}</span>
          <Badge tone={KIND_TONE[e.kind]}>{KIND_LABEL[e.kind]}</Badge>
          {broken && <Badge tone="rose">Hash mismatch</Badge>}
        </div>
        <span className="text-xs text-stone-500">{fmtTime(e.timestamp)}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-stone-800">
          <span className="font-semibold">{e.from}</span> <span className="text-stone-400">→</span> <span className="font-semibold">{e.to}</span>
        </p>
        <p className="font-bold tabular-nums">{rm(e.amount)}</p>
      </div>
      <p className="mt-0.5 text-xs text-stone-500">{e.rule}</p>
      <p className="mt-1 break-all font-mono text-[10px] text-stone-400">
        prev {e.prevHash.slice(0, 16)}… · hash {e.hash.slice(0, 24)}…
      </p>
    </li>
  )
}
