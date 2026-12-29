import { useEffect, useState, type ReactNode } from 'react'
import type { Pet } from '../types'

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'teal' | 'amber' | 'rose' | 'violet' | 'sky' }) {
  const tones = {
    stone: 'bg-stone-100 text-stone-700',
    teal: 'bg-teal-50 text-teal-800 ring-teal-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    rose: 'bg-rose-50 text-rose-700 ring-rose-200',
    violet: 'bg-violet-50 text-violet-700 ring-violet-200',
    sky: 'bg-sky-50 text-sky-700 ring-sky-200',
  }
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ring-transparent ${tones[tone]}`}>{children}</span>
}

export function SyntheticBadge({ compact = false }: { compact?: boolean }) {
  return (
    <Badge tone="amber">
      <span aria-hidden>🧪</span> {compact ? 'Synthetic · Simulated' : 'Synthetic Demo Data · Simulated Transactions'}
    </Badge>
  )
}

export function Progress({ value, max, tone = 'teal' }: { value: number; max: number; tone?: 'teal' | 'amber' }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${tone === 'teal' ? 'bg-teal-600' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function ScoreBar({ label, value, hint }: { label: string; value: number; hint?: string }) {
  const color = value >= 70 ? 'bg-teal-600' : value >= 45 ? 'bg-amber-400' : 'bg-rose-400'
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium text-stone-700">{label}</span>
        <span className="tabular-nums text-stone-600">{value}/100</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-100">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(2, value)}%` }} />
      </div>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-stone-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-stone-500">{sub}</p>}
    </div>
  )
}

export function PetAvatar({ pet, size = 56 }: { pet: Pet; size?: number }) {
  const [a, b] = pet.palette
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-2xl text-2xl shadow-inner"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: size * 0.5 }}
      aria-hidden
      title="Illustrated avatar (no photo bundled)"
    >
      {pet.species === 'Dog' ? '🐶' : '🐱'}
    </div>
  )
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setDone(true)
  }
  return (
    <button type="button" className="btn btn-secondary px-3 py-1.5 text-xs" onClick={copy}>
      {done ? '✓ Copied' : label}
    </button>
  )
}

export function SectionTitle({ eyebrow, title, desc }: { eyebrow?: string; title: string; desc?: ReactNode }) {
  return (
    <div className="mb-5">
      {eyebrow && <p className="text-xs font-bold uppercase tracking-widest text-teal-700">{eyebrow}</p>}
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">{title}</h1>
      {desc && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-stone-600 sm:text-base">{desc}</p>}
    </div>
  )
}

export function rm(x: number): string {
  return `RM ${x.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function download(filename: string, content: string, type = 'application/json') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function fmtTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}
