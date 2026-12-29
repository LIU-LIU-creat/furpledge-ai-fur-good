import rawModel from '../data/longstay_model.json'
import type { Pet } from '../types'

/**
 * Long-stay risk model trained in notebooks/furpledge_modeling.ipynb on the
 * PetFinder Adoption Prediction starter data (target AdoptionSpeed == 4).
 * Compact LightGBM trees evaluated in plain TypeScript.
 */

interface Tree { f: number[]; t: number[]; l: number[]; r: number[]; v: number[] }
interface LongStayModel {
  features: string[]
  trees: Tree[]
  platt: [number, number]
  wait: { classes: Tree[][]; midpoints: number[] }
  breeds: { id: number; code: number; type: number; name: string; key: string }[]
  commonBreeds: number[]
  colors: { id: number; name: string }[]
  riskQuantiles: number[]
  baseRate: number
}

export const LONGSTAY = rawModel as unknown as LongStayModel

function evalTrees(trees: Tree[], x: number[]): number {
  let s = 0
  for (const T of trees) {
    let i = 0
    while (T.f[i] >= 0) i = x[T.f[i]] <= T.t[i] ? T.l[i] : T.r[i]
    s += T.v[i]
  }
  return s
}

export interface ListingInput {
  Type: number
  Age: number
  Breed1: number
  Gender: number
  Color1: number
  MaturitySize: number
  FurLength: number
  Vaccinated: number
  Dewormed: number
  Sterilized: number
  Health: number
  Quantity: number
  Fee: number
  Name: string
  PhotoAmt: number
}

const NO_NAME = new Set(['no name', 'no name yet', 'unnamed', 'unknown', 'none'])

export function listingFeatures(r: ListingInput): number[] {
  const age = Math.min(255, Math.max(0, r.Age))
  const nm = r.Name.trim().toLowerCase()
  const breed = LONGSTAY.breeds.find((b) => b.id === r.Breed1)
  const f: Record<string, number> = {
    Type: r.Type,
    Age: age,
    LogAge: Math.log1p(age),
    BreedCode: breed ? breed.code : 0,
    CommonBreed: LONGSTAY.commonBreeds.includes(r.Breed1) ? 1 : 0,
    Gender: r.Gender,
    Color1: r.Color1,
    MaturitySize: r.MaturitySize,
    FurLength: r.FurLength,
    Vaccinated: r.Vaccinated,
    Dewormed: r.Dewormed,
    Sterilized: r.Sterilized,
    Health: r.Health,
    Quantity: r.Quantity,
    Fee: r.Fee,
    LogFee: Math.log1p(r.Fee),
    CareCount: (r.Vaccinated === 1 ? 1 : 0) + (r.Dewormed === 1 ? 1 : 0) + (r.Sterilized === 1 ? 1 : 0),
    HasName: nm.length > 0 && !NO_NAME.has(nm) ? 1 : 0,
    PhotoAmt: r.PhotoAmt,
  }
  return LONGSTAY.features.map((k) => f[k])
}

export function predictListing(r: ListingInput): { risk: number; waitDays: number } {
  const x = listingFeatures(r)
  const z = evalTrees(LONGSTAY.trees, x)
  let p = 1 / (1 + Math.exp(-z))
  const [a, b] = LONGSTAY.platt
  if (a !== 1 || b !== 0) {
    const q = Math.min(1 - 1e-6, Math.max(1e-6, p))
    p = 1 / (1 + Math.exp(-(a * Math.log(q / (1 - q)) + b)))
  }
  const zs = LONGSTAY.wait.classes.map((c) => evalTrees(c, x))
  const mx = Math.max(...zs)
  const es = zs.map((v) => Math.exp(v - mx))
  const sum = es.reduce((s, v) => s + v, 0)
  const waitDays = es.reduce((s, v, i) => s + (v / sum) * LONGSTAY.wait.midpoints[i], 0)
  return { risk: p, waitDays }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

/** Map free-text breed to the model's breed vocabulary. */
export function breedId(species: Pet['species'], breed: string): number {
  const type = species === 'Dog' ? 1 : 2
  const key = norm(breed)
  if (key.includes('mixed') || key === 'mongrel' || key === 'mutt') return species === 'Dog' ? 307 : 266
  if (species === 'Cat' && key.includes('domestic')) {
    if (key.includes('long')) return 264
    if (key.includes('medium')) return 265
    return 266
  }
  let best: { id: number; len: number } | null = null
  for (const b of LONGSTAY.breeds) {
    if (b.type !== type) continue
    if (key === b.key) return b.id
    if (b.key.length >= 4 && key.includes(b.key) && (!best || b.key.length > best.len)) best = { id: b.id, len: b.key.length }
  }
  return best ? best.id : 0
}

export function listingFromPet(pet: Pet): ListingInput {
  return {
    Type: pet.species === 'Dog' ? 1 : 2,
    Age: pet.ageMonths,
    Breed1: breedId(pet.species, pet.breed),
    Gender: pet.gender === 'Male' ? 1 : 2,
    Color1: pet.color ?? 2,
    MaturitySize: pet.maturitySize ?? 2,
    FurLength: pet.furLength ?? 1,
    Vaccinated: pet.vaccinated,
    Dewormed: pet.dewormed,
    Sterilized: pet.sterilized,
    Health: pet.health,
    Quantity: pet.quantity ?? 1,
    Fee: pet.fee ?? 0,
    Name: pet.name,
    PhotoAmt: pet.photoCount,
  }
}

/** Percentile (0-100) of a value within 21 evenly spaced quantiles. */
export function percentile(q: number[], v: number): number {
  if (v <= q[0]) return 0
  if (v >= q[q.length - 1]) return 100
  for (let i = 1; i < q.length; i++) {
    if (v <= q[i]) {
      const span = q[i] - q[i - 1] || 1
      return ((i - 1 + (v - q[i - 1]) / span) / (q.length - 1)) * 100
    }
  }
  return 100
}
