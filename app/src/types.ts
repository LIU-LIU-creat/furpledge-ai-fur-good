// Core domain types for FurPledge.
// All pets, rescuers, sponsors and transactions in this prototype are SYNTHETIC DEMO DATA.

export type Species = 'Dog' | 'Cat'
/** Mirrors the coding used by the PetFinder Adoption Prediction starter data. */
export type TriState = 1 | 2 | 3 // 1 = Yes, 2 = No, 3 = Not sure
export type HealthCode = 1 | 2 | 3 // 1 = Healthy, 2 = Minor injury, 3 = Serious injury

export type NeedCategory = 'food' | 'vaccine' | 'sterilization' | 'medical' | 'deworming'

export interface NeedItem {
  id: string
  category: NeedCategory
  label: string
  target: number
  funded: number
}

export interface Pet {
  id: string
  name: string
  species: Species
  breed: string
  ageMonths: number
  gender: 'Male' | 'Female'
  health: HealthCode
  vaccinated: TriState
  dewormed: TriState
  sterilized: TriState
  waitingDays: number
  /** Optional listing fields in PetFinder Adoption Prediction coding, used by the long-stay model. */
  color?: number
  maturitySize?: number
  furLength?: number
  quantity?: number
  fee?: number
  /** Listing photo quality 0-100 (percentile from the trained photo model when a photo is uploaded). */
  photoScore: number
  photoCount: number
  rescuer: string
  rescuerKind: 'Independent rescuer' | 'Small shelter'
  story: string
  needs: NeedItem[]
  palette: [string, string]
  addedByJudge?: boolean
  createdAt: string
}

export interface Contribution {
  feature: string
  label: string
  value: string
  points: number
  maxPoints: number
  explanation: string
}

export interface BurdenResult {
  score: number
  contributions: Contribution[]
  longStayRisk: number
  riskPercentile: number
  expectedWaitDays: number
  expectedWait: string
  recommendedGoal: number
  remainingGap: number
}

export type LedgerKind =
  | 'genesis'
  | 'sponsor_pool'
  | 'allocation'
  | 'micro_donation'
  | 'budget_overflow'

export interface LedgerEntry {
  index: number
  timestamp: string
  kind: LedgerKind
  from: string
  to: string
  amount: number
  petId?: string
  petName?: string
  itemId?: string
  itemLabel?: string
  rule: string
  ref?: string
  prevHash: string
  hash: string
}

export type CheckStatus = 'approved' | 'duplicate' | 'low_quality' | 'daily_cap' | 'budget_exhausted' | 'challenge_mismatch'

export interface CheckScores {
  sharpness: number
  exposure: number
  contrast: number
  composition: number
  resolution: number
  challengeFit: number
  overall: number
}

export interface CheckLog {
  id: string
  timestamp: string
  day: string
  source: string
  challengeId: string
  challengeTitle: string
  status: CheckStatus
  reason: string
  dhash: string
  bhash?: string
  nearestDistance: number | null
  width: number
  height: number
  scores: CheckScores
  amount: number
  engine: string
  thumbnail?: string
}

export interface SponsorConfig {
  brandName: string
  campaignBudget: number
  amountPerCheckin: number
  dailyCapPerUser: number
  minQuality: number
  duplicateDistance: number
}

export interface UserState {
  streak: number
  lastApprovedDay: string | null
  points: number
  approvedTotal: number
}

export interface DonorStats {
  uploads: number
  microDonations: number
  microDonationTotal: number
}

export interface AppState {
  version: 1
  pets: Pet[]
  ledger: LedgerEntry[]
  checks: CheckLog[]
  /** Perceptual hashes of photos that were approved (anti-duplicate memory). */
  approvedHashes: { dhash: string; bhash?: string; cropDhash?: string; cropBhash?: string; day: string; source: string }[]
  sponsor: SponsorConfig
  user: UserState
  stats: DonorStats
}
