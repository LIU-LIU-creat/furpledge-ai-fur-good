import metrics from '../data/model_metrics.json'
import { DEFAULT_SPONSOR, SEED_PETS, need } from '../data/seed'
import type { AppState, CheckLog, LedgerEntry, NeedItem, Pet, SponsorConfig } from '../types'
import { allocatePool, applyDirected, computeBurden, remainingGap, round2 } from './burden'
import { appendEntry, genesisEntry } from './ledger'

const DUP = metrics.duplicate.config

const KEY = 'furpledge.v2.state'

export function localDay(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number)
  const [by, bm, bd] = b.split('-').map(Number)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000)
}

function clonePets(): Pet[] {
  return SEED_PETS.map((p) => ({ ...p, needs: p.needs.map((n) => ({ ...n })), palette: [...p.palette] as [string, string] }))
}

/** Build the initial demo state, including a short synthetic history so the ledger is not empty. */
export async function createInitialState(): Promise<AppState> {
  let pets = clonePets()
  const t0 = new Date(Date.now() - 3 * 86400000)
  let ledger = await genesisEntry(t0.toISOString())
  const history: { dayOffset: number; sponsor: number; micro?: { petId: string; item: NeedItem['category']; amount: number; donor: string } }[] = [
    { dayOffset: 3, sponsor: 2.5 },
    { dayOffset: 3, sponsor: 2.5, micro: { petId: 'pet-luna', item: 'medical', amount: 60, donor: 'Demo donor #104' } },
    { dayOffset: 2, sponsor: 2.5 },
    { dayOffset: 2, sponsor: 2.5, micro: { petId: 'pet-milo', item: 'food', amount: 25, donor: 'Demo donor #217' } },
    { dayOffset: 1, sponsor: 2.5 },
    { dayOffset: 1, sponsor: 2.5, micro: { petId: 'pet-kicap', item: 'vaccine', amount: 45, donor: 'Demo donor #311' } },
  ]
  let i = 0
  for (const h of history) {
    i++
    const ts = new Date(Date.now() - h.dayOffset * 86400000 + i * 60000).toISOString()
    const ref = `seed-${i}`
    ledger = await appendEntry(ledger, {
      timestamp: ts,
      kind: 'sponsor_pool',
      from: DEFAULT_SPONSOR.brandName,
      to: 'Sponsor pool',
      amount: h.sponsor,
      rule: 'Verified daily challenge check-in (seeded synthetic history).',
      ref,
    })
    const alloc = allocatePool(pets, h.sponsor)
    pets = alloc.pets
    for (const s of alloc.shares) {
      ledger = await appendEntry(ledger, {
        timestamp: ts,
        kind: 'allocation',
        from: 'Sponsor pool',
        to: `${s.petName} · ${s.itemLabel}`,
        amount: s.amount,
        petId: s.petId,
        petName: s.petName,
        itemId: s.itemId,
        itemLabel: s.itemLabel,
        rule: `Care-burden weighted split (burden ${s.burden.toFixed(1)}, pet share ${Math.round(s.weightShare * 100)}%).`,
        ref,
      })
    }
    if (h.micro) {
      const pet = pets.find((p) => p.id === h.micro!.petId)!
      const item = pet.needs.find((n) => n.category === h.micro!.item)
      const res = applyDirected(pets, pet.id, h.micro.amount, item?.id)
      pets = res.pets
      for (const a of res.applied) {
        ledger = await appendEntry(ledger, {
          timestamp: ts,
          kind: 'micro_donation',
          from: h.micro.donor,
          to: `${pet.name} · ${a.itemLabel}`,
          amount: a.amount,
          petId: pet.id,
          petName: pet.name,
          itemId: a.itemId,
          itemLabel: a.itemLabel,
          rule: 'Directed micro-donation chosen by the donor (simulated payment).',
          ref: `seed-micro-${i}`,
        })
      }
    }
  }
  return {
    version: 1,
    pets,
    ledger,
    checks: [],
    approvedHashes: [],
    sponsor: { ...DEFAULT_SPONSOR },
    user: { streak: 0, lastApprovedDay: null, points: 0, approvedTotal: 0 },
    stats: { uploads: 0, microDonations: 3, microDonationTotal: 130 },
  }
}

export function loadState(): AppState | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AppState
    if (parsed.version !== 1 || !Array.isArray(parsed.pets) || !Array.isArray(parsed.ledger)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Storage full or blocked (private mode): the demo keeps working in memory.
  }
}

export function sponsorSpent(ledger: LedgerEntry[]): number {
  return round2(ledger.filter((e) => e.kind === 'sponsor_pool').reduce((s, e) => s + e.amount, 0))
}

export function approvedToday(checks: CheckLog[], day = localDay()): number {
  return checks.filter((c) => c.day === day && c.status === 'approved').length
}

export interface CheckInput {
  source: string
  challengeId: string
  challengeTitle: string
  dhash: string
  dhashMirror: string
  bhash: string
  bhashMirror: string
  crop: { dhash: string; dhashMirror: string; bhash: string; bhashMirror: string }
  width: number
  height: number
  scores: CheckLog['scores']
  qualityPass: boolean
  qualityNotes: string[]
  engine: string
  thumbnail?: string
  nearest: (known: string[]) => number | null
}

export interface CheckOutcome {
  state: AppState
  log: CheckLog
  shares: { petName: string; itemLabel: string; amount: number }[]
}

function hamming(a: string, b: string): number {
  let dist = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (x) {
      dist += x & 1
      x >>= 1
    }
  }
  return dist + Math.abs(a.length - b.length) * 4
}

/** Run anti-abuse rules and, if approved, fund and allocate the sponsor contribution. */
export async function processCheck(state: AppState, input: CheckInput): Promise<CheckOutcome> {
  const now = new Date()
  const day = localDay(now)
  const cfg = state.sponsor
  // Thresholds calibrated on real Pawpularity photos (notebooks/furpledge_modeling.ipynb, section C).
  // Mirrors are compared for every hash; the crop branch compares the stored centre crop with
  // the query and the stored full image with the query's centre crop.
  let nearest: number | null = null
  let duplicate = false
  const both = (a: string, am: string, ref: string) => Math.min(hamming(a, ref), hamming(am, ref))
  for (const k of state.approvedHashes) {
    const d = both(input.dhash, input.dhashMirror, k.dhash)
    nearest = nearest === null ? d : Math.min(nearest, d)
    if (d <= cfg.duplicateDistance) duplicate = true
    if (k.bhash) {
      const bd = both(input.bhash, input.bhashMirror, k.bhash)
      if (bd <= DUP.bhash && d <= DUP.gate) duplicate = true
      if (DUP.cropDhash !== null && DUP.cropBhash !== null && k.cropDhash && k.cropBhash) {
        const cd = Math.min(both(input.dhash, input.dhashMirror, k.cropDhash), both(input.crop.dhash, input.crop.dhashMirror, k.dhash))
        const cb = Math.min(both(input.bhash, input.bhashMirror, k.cropBhash), both(input.crop.bhash, input.crop.bhashMirror, k.bhash))
        if (cd <= DUP.cropDhash && cb <= DUP.cropBhash) duplicate = true
      }
    }
  }

  let status: CheckLog['status'] = 'approved'
  let reason = 'Passed all checks.'
  const todayApproved = approvedToday(state.checks, day)
  const budgetLeft = round2(cfg.campaignBudget - sponsorSpent(state.ledger))

  if (duplicate) {
    status = 'duplicate'
    reason = `Duplicate photo: perceptual hash is ${nearest} bit${nearest === 1 ? '' : 's'} away from a previously approved photo (limit ${cfg.duplicateDistance}). Mirrored, resized, recompressed and cropped copies are also checked with a 256-bit block hash.`
  } else if (Math.min(input.width, input.height) < 200) {
    status = 'low_quality'
    reason = `Resolution too low (${input.width}×${input.height}). The shorter side must be at least 200 px.`
  } else if (!input.qualityPass) {
    status = 'low_quality'
    reason = `Quality score ${input.scores.overall}/100 is below the minimum ${cfg.minQuality}. ${input.qualityNotes.join(' ')}`.trim()
  } else if (input.scores.challengeFit < 35) {
    status = 'challenge_mismatch'
    reason = `Challenge fit ${input.scores.challengeFit}/100 is too low for "${input.challengeTitle}".`
  } else if (todayApproved >= cfg.dailyCapPerUser) {
    status = 'daily_cap'
    reason = `Daily limit reached: ${todayApproved}/${cfg.dailyCapPerUser} approved check-ins today on this device.`
  } else if (budgetLeft < cfg.amountPerCheckin) {
    status = 'budget_exhausted'
    reason = `Campaign budget exhausted: RM ${budgetLeft.toFixed(2)} left, RM ${cfg.amountPerCheckin.toFixed(2)} needed.`
  }

  const approved = status === 'approved'
  const amount = approved ? cfg.amountPerCheckin : 0
  const log: CheckLog = {
    id: `chk-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.toISOString(),
    day,
    source: input.source,
    challengeId: input.challengeId,
    challengeTitle: input.challengeTitle,
    status,
    reason,
    dhash: input.dhash,
    nearestDistance: nearest,
    width: input.width,
    height: input.height,
    scores: input.scores,
    amount,
    engine: input.engine,
    thumbnail: input.thumbnail,
  }

  let next: AppState = {
    ...state,
    checks: [log, ...state.checks].slice(0, 200),
    stats: { ...state.stats, uploads: state.stats.uploads + 1 },
  }
  const shares: CheckOutcome['shares'] = []
  if (!approved) return { state: next, log, shares }

  const ts = now.toISOString()
  let ledger = await appendEntry(next.ledger, {
    timestamp: ts,
    kind: 'sponsor_pool',
    from: cfg.brandName,
    to: 'Sponsor pool',
    amount,
    rule: `Verified check-in "${input.challengeTitle}" · quality ${input.scores.overall}/100 · ${input.engine}.`,
    ref: log.id,
  })
  const alloc = allocatePool(next.pets, amount)
  for (const s of alloc.shares) {
    ledger = await appendEntry(ledger, {
      timestamp: ts,
      kind: 'allocation',
      from: 'Sponsor pool',
      to: `${s.petName} · ${s.itemLabel}`,
      amount: s.amount,
      petId: s.petId,
      petName: s.petName,
      itemId: s.itemId,
      itemLabel: s.itemLabel,
      rule: `Care-burden weighted split (burden ${s.burden.toFixed(1)}, pet share ${Math.round(s.weightShare * 100)}%).`,
      ref: log.id,
    })
    shares.push({ petName: s.petName, itemLabel: s.itemLabel, amount: s.amount })
  }

  const u = next.user
  let streak = u.streak
  if (u.lastApprovedDay !== day) {
    streak = u.lastApprovedDay && daysBetween(u.lastApprovedDay, day) === 1 ? u.streak + 1 : 1
  }
  next = {
    ...next,
    pets: alloc.pets,
    ledger,
    approvedHashes: [...next.approvedHashes, { dhash: input.dhash, bhash: input.bhash, cropDhash: input.crop.dhash, cropBhash: input.crop.bhash, day, source: input.source }].slice(-500),
    user: {
      streak,
      lastApprovedDay: day,
      points: u.points + 10 + Math.min(streak, 7) * 2,
      approvedTotal: u.approvedTotal + 1,
    },
  }
  return { state: next, log, shares }
}

export async function donate(
  state: AppState,
  petId: string,
  itemId: string | undefined,
  amount: number,
  donor: string,
): Promise<{ state: AppState; applied: number }> {
  const pet = state.pets.find((p) => p.id === petId)
  if (!pet || amount <= 0) return { state, applied: 0 }
  const res = applyDirected(state.pets, petId, amount, itemId)
  let ledger = state.ledger
  const ts = new Date().toISOString()
  const ref = `don-${Date.now()}`
  for (const a of res.applied) {
    ledger = await appendEntry(ledger, {
      timestamp: ts,
      kind: 'micro_donation',
      from: donor,
      to: `${pet.name} · ${a.itemLabel}`,
      amount: a.amount,
      petId,
      petName: pet.name,
      itemId: a.itemId,
      itemLabel: a.itemLabel,
      rule: itemId && a.itemId !== itemId ? 'Directed micro-donation; overflow moved to the next open need (simulated payment).' : 'Directed micro-donation chosen by the donor (simulated payment).',
      ref,
    })
  }
  const applied = round2(res.applied.reduce((s, a) => s + a.amount, 0))
  return {
    state: {
      ...state,
      pets: res.pets,
      ledger,
      stats: { ...state.stats, microDonations: state.stats.microDonations + 1, microDonationTotal: round2(state.stats.microDonationTotal + applied) },
    },
    applied,
  }
}

export interface NewPetInput {
  name: string
  species: Pet['species']
  breed: string
  ageMonths: number
  gender: Pet['gender']
  health: Pet['health']
  vaccinated: Pet['vaccinated']
  dewormed: Pet['dewormed']
  sterilized: Pet['sterilized']
  waitingDays: number
  photoScore: number
  photoCount: number
  rescuer: string
  medicalCost: number
  foodWeeks: number
  color: number
  maturitySize: number
  furLength: number
  quantity: number
  fee: number
}

/** Build itemized needs from the profile, so the recommended goal is explainable. */
export function buildPetFromInput(input: NewPetInput): Pet {
  const needs: NeedItem[] = []
  if (input.foodWeeks > 0) needs.push(need('food', `${input.foodWeeks} week${input.foodWeeks === 1 ? '' : 's'} of food`, input.foodWeeks * 25))
  if (input.vaccinated !== 1) needs.push(need('vaccine', 'Basic vaccination', 45))
  if (input.dewormed !== 1) needs.push(need('deworming', 'Deworming', 15))
  if (input.sterilized !== 1) needs.push(need('sterilization', input.gender === 'Female' ? 'Spaying' : 'Neutering', 120))
  if (input.medicalCost > 0) needs.push(need('medical', input.health === 3 ? 'Injury treatment' : 'Medical care', input.medicalCost))
  const palettes: [string, string][] = [
    ['#5eead4', '#0f766e'],
    ['#fcd34d', '#b45309'],
    ['#c4b5fd', '#6d28d9'],
    ['#fda4af', '#be123c'],
  ]
  return {
    id: `pet-judge-${Date.now()}`,
    name: input.name.trim() || 'Unnamed pet',
    species: input.species,
    breed: input.breed.trim() || (input.species === 'Dog' ? 'Mixed breed' : 'Domestic Shorthair'),
    ageMonths: input.ageMonths,
    gender: input.gender,
    health: input.health,
    vaccinated: input.vaccinated,
    dewormed: input.dewormed,
    sterilized: input.sterilized,
    waitingDays: input.waitingDays,
    photoScore: input.photoScore,
    photoCount: input.photoCount,
    color: input.color,
    maturitySize: input.maturitySize,
    furLength: input.furLength,
    quantity: input.quantity,
    fee: input.fee,
    rescuer: input.rescuer.trim() || 'Synthetic rescuer (judge entry)',
    rescuerKind: 'Independent rescuer',
    story: 'Added during evaluation. Synthetic Demo Data.',
    needs,
    palette: palettes[Math.floor(Math.random() * palettes.length)],
    addedByJudge: true,
    createdAt: new Date().toISOString(),
  }
}

export function updateSponsor(state: AppState, patch: Partial<SponsorConfig>): AppState {
  return { ...state, sponsor: { ...state.sponsor, ...patch } }
}

/** Demo helper: mark the last approved day as yesterday so a judge can see the streak grow today. */
export function simulateYesterday(state: AppState): AppState {
  const y = new Date(Date.now() - 86400000)
  return { ...state, user: { ...state.user, lastApprovedDay: localDay(y), streak: Math.max(1, state.user.streak) } }
}

export function rankedPets(pets: Pet[]): { pet: Pet; burden: ReturnType<typeof computeBurden> }[] {
  return pets.map((pet) => ({ pet, burden: computeBurden(pet) })).sort((a, b) => b.burden.score - a.burden.score)
}

export function petFunded(pet: Pet): number {
  return round2(pet.needs.reduce((s, n) => s + n.funded, 0))
}

export { remainingGap }
