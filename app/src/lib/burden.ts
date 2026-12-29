import type { BurdenResult, Contribution, NeedItem, Pet } from '../types'
import { LONGSTAY, listingFromPet, percentile, predictListing } from './longstay'

/**
 * Care Burden Score.
 *
 * score = long-stay risk + health + age vulnerability + medical cost pressure
 *       + sterilization gap + vaccination / deworming gap + photo visibility penalty
 *
 * The long-stay term is the output of a LightGBM model trained on the PetFinder
 * Adoption Prediction starter data (AdoptionSpeed = 4), validated with
 * RescuerID-grouped cross-validation. The remaining weights are design
 * assumptions for care cost, not fitted coefficients.
 */

export const BURDEN_WEIGHTS = {
  longStay: 30,
  health: 18,
  age: 12,
  medicalCost: 16,
  sterilization: 8,
  prevention: 6,
  photo: 10,
} as const

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const round1 = (x: number) => Math.round(x * 10) / 10

export function remainingGap(needs: NeedItem[]): number {
  return round2(needs.reduce((s, n) => s + Math.max(0, n.target - n.funded), 0))
}

export function round2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100
}

export function totalTarget(needs: NeedItem[]): number {
  return round2(needs.reduce((s, n) => s + n.target, 0))
}

/** Model probability that the pet is still waiting after 100 days. */
export function longStayRisk(pet: Pet): number {
  return predictListing(listingFromPet(pet)).risk
}

export function expectedWaitLabel(days: number): string {
  return `Expected wait ≈ ${Math.round(days)} days`
}

export function computeBurden(pet: Pet): BurdenResult {
  const c: Contribution[] = []
  const { risk, waitDays } = predictListing(listingFromPet(pet))
  const pct = percentile(LONGSTAY.riskQuantiles, risk)

  c.push({
    feature: 'longStay',
    label: 'Long-stay risk',
    value: `${Math.round(risk * 100)}% chance of waiting >100 days · higher than ${Math.round(pct)}% of listings`,
    points: round1(BURDEN_WEIGHTS.longStay * (pct / 100)),
    maxPoints: BURDEN_WEIGHTS.longStay,
    explanation: 'Predicted by the trained long-stay model; points scale with the risk percentile.',
  })

  const healthPts = pet.health === 1 ? 0 : pet.health === 2 ? 9 : 18
  c.push({
    feature: 'health',
    label: 'Health condition',
    value: pet.health === 1 ? 'Healthy' : pet.health === 2 ? 'Minor injury / illness' : 'Serious injury / illness',
    points: healthPts,
    maxPoints: BURDEN_WEIGHTS.health,
    explanation: 'Injured or sick animals cost more to care for and are adopted more slowly.',
  })

  const senior = pet.species === 'Dog' ? pet.ageMonths >= 84 : pet.ageMonths >= 120
  const baby = pet.ageMonths <= 4
  const agePts = senior ? 12 : baby ? 7 : pet.ageMonths >= 36 ? 4 : 1
  c.push({
    feature: 'age',
    label: 'Age vulnerability',
    value: `${pet.ageMonths} months${senior ? ' · senior' : baby ? ' · baby' : ''}`,
    points: agePts,
    maxPoints: BURDEN_WEIGHTS.age,
    explanation: 'Seniors are overlooked most; very young animals need extra feeding and vaccines.',
  })

  const medicalRemaining = pet.needs
    .filter((n) => n.category === 'medical')
    .reduce((s, n) => s + Math.max(0, n.target - n.funded), 0)
  const medPts = round1(BURDEN_WEIGHTS.medicalCost * clamp(medicalRemaining / 400, 0, 1))
  c.push({
    feature: 'medicalCost',
    label: 'Unfunded medical cost',
    value: `RM ${round2(medicalRemaining)} outstanding`,
    points: medPts,
    maxPoints: BURDEN_WEIGHTS.medicalCost,
    explanation: 'Outstanding veterinary costs relative to RM 400 (capped).',
  })

  const sterPts = pet.sterilized === 1 ? 0 : pet.sterilized === 3 ? 4 : 8
  c.push({
    feature: 'sterilization',
    label: 'Sterilization gap',
    value: pet.sterilized === 1 ? 'Sterilized' : pet.sterilized === 3 ? 'Not sure' : 'Not sterilized',
    points: sterPts,
    maxPoints: BURDEN_WEIGHTS.sterilization,
    explanation: 'Unsterilized animals add surgery cost and future litters for rescuers.',
  })

  const prevRaw = (pet.vaccinated === 1 ? 0 : pet.vaccinated === 3 ? 1.5 : 3) + (pet.dewormed === 1 ? 0 : pet.dewormed === 3 ? 1.5 : 3)
  c.push({
    feature: 'prevention',
    label: 'Vaccination & deworming gap',
    value: `Vaccinated: ${tri(pet.vaccinated)} · Dewormed: ${tri(pet.dewormed)}`,
    points: prevRaw,
    maxPoints: BURDEN_WEIGHTS.prevention,
    explanation: 'Missing preventive care is a direct, itemizable cost.',
  })

  const photoPts = round1(BURDEN_WEIGHTS.photo * (1 - clamp(pet.photoScore, 0, 100) / 100) * (pet.photoCount <= 1 ? 1 : 0.8))
  c.push({
    feature: 'photo',
    label: 'Photo visibility penalty',
    value: `Photo score ${pet.photoScore}/100 · ${pet.photoCount} photo${pet.photoCount === 1 ? '' : 's'}`,
    points: photoPts,
    maxPoints: BURDEN_WEIGHTS.photo,
    explanation: 'Weak or missing listing photos reduce views, so these pets are easier to overlook.',
  })

  const score = round1(clamp(c.reduce((s, x) => s + x.points, 0), 0, 100))
  const gap = remainingGap(pet.needs)
  return {
    score,
    contributions: c,
    longStayRisk: risk,
    riskPercentile: pct,
    expectedWaitDays: waitDays,
    expectedWait: expectedWaitLabel(waitDays),
    recommendedGoal: totalTarget(pet.needs),
    remainingGap: gap,
  }
}

function tri(v: 1 | 2 | 3): string {
  return v === 1 ? 'Yes' : v === 2 ? 'No' : 'Not sure'
}

export interface AllocationShare {
  petId: string
  petName: string
  itemId: string
  itemLabel: string
  amount: number
  burden: number
  weightShare: number
}

const NEED_PRIORITY: Record<NeedItem['category'], number> = {
  medical: 0,
  food: 1,
  vaccine: 2,
  deworming: 3,
  sterilization: 4,
}

/**
 * Split `amount` across pets in proportion to Care Burden Score ^ 1.35, so
 * higher-burden pets get a larger share without starving the rest. Money a pet
 * cannot absorb (its gap is filled) is redistributed to the others.
 * Inside a pet, funds fill itemized needs in priority order.
 * Works on copies; returns updated pets and the itemized shares.
 */
export function allocatePool(pets: Pet[], amount: number): { pets: Pet[]; shares: AllocationShare[] } {
  const next: Pet[] = pets.map((p) => ({ ...p, needs: p.needs.map((n) => ({ ...n })) }))
  const burdens = new Map(next.map((p) => [p.id, computeBurden(p).score]))
  const perPet = new Map<string, number>()
  let remaining = round2(amount)

  for (let iter = 0; iter < 25 && remaining >= 0.01; iter++) {
    const eligible = next.filter((p) => remainingGap(p.needs) >= 0.01)
    if (eligible.length === 0) break
    const weights = eligible.map((p) => Math.pow(Math.max(1, burdens.get(p.id) ?? 1), 1.35))
    const sumW = weights.reduce((a, b) => a + b, 0)
    let moved = 0
    eligible.forEach((p, i) => {
      const want = (remaining * weights[i]) / sumW
      const give = Math.min(want, remainingGap(p.needs))
      if (give <= 0) return
      let left = give
      const ordered = [...p.needs].sort((a, b) => NEED_PRIORITY[a.category] - NEED_PRIORITY[b.category])
      for (const n of ordered) {
        if (left <= 0) break
        const gap = Math.max(0, n.target - n.funded)
        const add = Math.min(gap, left)
        n.funded = round2(n.funded + add)
        left -= add
      }
      const actual = give - Math.max(0, left)
      perPet.set(p.id, (perPet.get(p.id) ?? 0) + actual)
      moved += actual
    })
    if (moved < 0.005) break
    remaining = round2(remaining - moved)
  }

  // Convert per-pet totals into per-item shares by replaying the fill order on the originals.
  const shares: AllocationShare[] = []
  const totalGiven = [...perPet.values()].reduce((a, b) => a + b, 0)
  for (const p of next) {
    const given = perPet.get(p.id)
    if (!given || given < 0.005) continue
    const original = pets.find((o) => o.id === p.id)
    if (!original) continue
    for (const n of p.needs) {
      const before = original.needs.find((o) => o.id === n.id)?.funded ?? 0
      const delta = round2(n.funded - before)
      if (delta >= 0.005) {
        shares.push({
          petId: p.id,
          petName: p.name,
          itemId: n.id,
          itemLabel: n.label,
          amount: delta,
          burden: burdens.get(p.id) ?? 0,
          weightShare: totalGiven > 0 ? given / totalGiven : 0,
        })
      }
    }
  }

  // Fix rounding drift so the itemized shares add up to what was actually allocated.
  const shareSum = round2(shares.reduce((s, x) => s + x.amount, 0))
  const drift = round2(totalGiven - shareSum)
  if (shares.length > 0 && Math.abs(drift) >= 0.01) {
    shares[shares.length - 1].amount = round2(shares[shares.length - 1].amount + drift)
  }
  return { pets: next, shares }
}

/** Apply a directed donation to one pet, optionally to one item; overflow spills to the pet's other needs. */
export function applyDirected(
  pets: Pet[],
  petId: string,
  amount: number,
  itemId?: string,
): { pets: Pet[]; applied: { itemId: string; itemLabel: string; amount: number }[]; unapplied: number } {
  const next = pets.map((p) => ({ ...p, needs: p.needs.map((n) => ({ ...n })) }))
  const pet = next.find((p) => p.id === petId)
  const applied: { itemId: string; itemLabel: string; amount: number }[] = []
  if (!pet) return { pets: next, applied, unapplied: amount }
  let left = amount
  const order = [...pet.needs].sort((a, b) => {
    if (a.id === itemId) return -1
    if (b.id === itemId) return 1
    return NEED_PRIORITY[a.category] - NEED_PRIORITY[b.category]
  })
  for (const n of order) {
    if (left < 0.005) break
    const gap = Math.max(0, n.target - n.funded)
    const add = round2(Math.min(gap, left))
    if (add <= 0) continue
    n.funded = round2(n.funded + add)
    left = round2(left - add)
    applied.push({ itemId: n.id, itemLabel: n.label, amount: add })
  }
  return { pets: next, applied, unapplied: round2(Math.max(0, left)) }
}
