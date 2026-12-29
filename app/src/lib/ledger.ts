import type { LedgerEntry, LedgerKind } from '../types'

export const GENESIS_PREV = '0'.repeat(64)

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

type EntryBody = Omit<LedgerEntry, 'index' | 'prevHash' | 'hash'>

/** Canonical serialization: fixed key order, amounts fixed to 2 decimals. */
export function canonical(e: Omit<LedgerEntry, 'hash'>): string {
  return JSON.stringify([
    e.index,
    e.timestamp,
    e.kind,
    e.from,
    e.to,
    e.amount.toFixed(2),
    e.petId ?? '',
    e.petName ?? '',
    e.itemId ?? '',
    e.itemLabel ?? '',
    e.rule,
    e.ref ?? '',
    e.prevHash,
  ])
}

export async function appendEntry(chain: LedgerEntry[], body: EntryBody): Promise<LedgerEntry[]> {
  const prev = chain.length > 0 ? chain[chain.length - 1].hash : GENESIS_PREV
  const partial: Omit<LedgerEntry, 'hash'> = { ...body, index: chain.length, prevHash: prev }
  const hash = await sha256Hex(canonical(partial))
  return [...chain, { ...partial, hash }]
}

export async function genesisEntry(timestamp: string): Promise<LedgerEntry[]> {
  return appendEntry([], {
    timestamp,
    kind: 'genesis',
    from: 'FurPledge demo',
    to: 'Public ledger',
    amount: 0,
    rule: 'Genesis block. All entries are Synthetic Demo Data / Simulated Transactions.',
  })
}

export interface VerifyResult {
  ok: boolean
  checked: number
  brokenAt: number | null
  message: string
}

export async function verifyChain(chain: LedgerEntry[]): Promise<VerifyResult> {
  for (let i = 0; i < chain.length; i++) {
    const e = chain[i]
    const expectedPrev = i === 0 ? GENESIS_PREV : chain[i - 1].hash
    if (e.index !== i) return { ok: false, checked: i, brokenAt: i, message: `Entry #${i}: index mismatch.` }
    if (e.prevHash !== expectedPrev) {
      return { ok: false, checked: i, brokenAt: i, message: `Entry #${i}: previous-hash link does not match entry #${i - 1}.` }
    }
    const { hash, ...rest } = e
    const recomputed = await sha256Hex(canonical(rest))
    if (recomputed !== hash) {
      return { ok: false, checked: i, brokenAt: i, message: `Entry #${i}: content hash does not match (the entry was modified).` }
    }
  }
  return { ok: true, checked: chain.length, brokenAt: null, message: `All ${chain.length} entries verified. Every hash and link is intact.` }
}

export const KIND_LABEL: Record<LedgerKind, string> = {
  genesis: 'Genesis',
  sponsor_pool: 'Brand sponsor → pool',
  allocation: 'Pool → pet item',
  micro_donation: 'Donor → pet item',
  budget_overflow: 'Unallocated remainder',
}
