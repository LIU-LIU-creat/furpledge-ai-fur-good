import { useMemo, useState } from 'react'
import { ITEM_CATALOG } from '../data/seed'
import { allocatePool, computeBurden } from '../lib/burden'
import { buildPetFromInput, donate, petFunded, rankedPets, type NewPetInput } from '../lib/store'
import type { AppState, HealthCode, Pet, TriState } from '../types'
import { Badge, PetAvatar, Progress, SectionTitle, SyntheticBadge, rm } from '../components/ui'
import { LongStayCard, PhotoModeToggle } from '../components/ModelCard'
import { LONGSTAY } from '../lib/longstay'
import { analyzeImage, fileToDataUrl } from '../lib/vision'

interface Props {
  state: AppState
  commit: (s: AppState) => void
}

const DEFAULT_FORM: NewPetInput = {
  name: '',
  species: 'Dog',
  breed: 'Mixed breed',
  ageMonths: 60,
  gender: 'Female',
  health: 2,
  vaccinated: 2,
  dewormed: 1,
  sterilized: 2,
  waitingDays: 95,
  photoScore: 45,
  photoCount: 1,
  rescuer: '',
  medicalCost: 80,
  foodWeeks: 3,
  color: 2,
  maturitySize: 2,
  furLength: 1,
  quantity: 1,
  fee: 0,
}

export default function AllocationPage({ state, commit }: Props) {
  const ranked = useMemo(() => rankedPets(state.pets), [state.pets])
  const [openId, setOpenId] = useState<string | null>(ranked[0]?.pet.id ?? null)
  const [donateFor, setDonateFor] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const preview = useMemo(() => allocatePool(state.pets, 10).shares, [state.pets])
  const previewByPet = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of preview) m.set(s.petId, (m.get(s.petId) ?? 0) + s.amount)
    return m
  }, [preview])

  const totalGap = state.pets.reduce((s, p) => s + p.needs.reduce((a, n) => a + Math.max(0, n.target - n.funded), 0), 0)
  const totalFunded = state.pets.reduce((s, p) => s + petFunded(p), 0)

  return (
    <div>
      <SectionTitle
        eyebrow="Care burden & smart allocation"
        title="Sponsorship flows first to the pets most likely to be overlooked."
        desc="Each synthetic rescue profile gets an explainable Care Burden Score from long-stay risk, health, age, unfunded medical cost, sterilization and preventive-care gaps, and photo visibility. Sponsor-pool money is split in proportion to burden^1.35 and fills each pet's itemized needs."
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SyntheticBadge />
        <Badge>{state.pets.length} pets in pool</Badge>
        <Badge tone="teal">Funded {rm(totalFunded)}</Badge>
        <Badge tone="amber">Remaining gap {rm(totalGap)}</Badge>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-3">
          {ranked.map(({ pet, burden }, idx) => {
            const open = openId === pet.id
            const target = pet.needs.reduce((s, n) => s + n.target, 0)
            const funded = petFunded(pet)
            return (
              <div key={pet.id} className="card p-4">
                <div className="flex gap-3">
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-xs font-bold text-stone-400">#{idx + 1}</span>
                    <PetAvatar pet={pet} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold">{pet.name}</h3>
                      <Badge>{pet.species}</Badge>
                      {pet.addedByJudge && <Badge tone="violet">Added by judge</Badge>}
                      {burden.score >= 60 && <Badge tone="rose">High burden</Badge>}
                    </div>
                    <p className="text-xs text-stone-500">
                      {pet.breed} · {pet.ageMonths} mo · waiting {pet.waitingDays} days · {pet.rescuer}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm text-stone-600">{pet.story}</p>
                    <div className="mt-2">
                      <div className="mb-1 flex justify-between text-xs text-stone-500">
                        <span>
                          Funded {rm(funded)} of {rm(target)}
                        </span>
                        <span>Next RM 10 of pool → {rm(previewByPet.get(pet.id) ?? 0)}</span>
                      </div>
                      <Progress value={funded} max={target} />
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold uppercase text-stone-500">Burden</p>
                    <p className={`text-3xl font-bold tabular-nums ${burden.score >= 60 ? 'text-rose-600' : burden.score >= 40 ? 'text-amber-600' : 'text-teal-700'}`}>{burden.score.toFixed(1)}</p>
                    <button type="button" className="mt-1 text-xs text-teal-700 underline" onClick={() => setOpenId(open ? null : pet.id)}>
                      {open ? 'Hide breakdown' : 'Why this score?'}
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="mt-4 grid gap-4 border-t border-stone-100 pt-4 md:grid-cols-2">
                    <div>
                      <p className="label">Feature contributions</p>
                      <ul className="space-y-2">
                        {burden.contributions.map((c) => (
                          <li key={c.feature}>
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-stone-700">{c.label}</span>
                              <span className="tabular-nums text-stone-600">
                                +{c.points.toFixed(1)} / {c.maxPoints}
                              </span>
                            </div>
                            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-stone-100">
                              <div className="h-full rounded-full bg-teal-600" style={{ width: `${(c.points / c.maxPoints) * 100}%` }} />
                            </div>
                            <p className="text-[11px] text-stone-500">
                              {c.value} — {c.explanation}
                            </p>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-stone-600">
                        <span className="font-semibold">{burden.expectedWait}</span> · Long-stay risk: <span className="font-semibold">{Math.round(burden.longStayRisk * 100)}%</span> · Recommended goal: <span className="font-semibold">{rm(burden.recommendedGoal)}</span>
                      </p>
                    </div>
                    <div>
                      <p className="label">Itemized needs</p>
                      <ul className="space-y-2">
                        {pet.needs.map((n) => (
                          <li key={n.id}>
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-stone-700">{n.label}</span>
                              <span className="tabular-nums text-stone-600">
                                {rm(n.funded)} / {rm(n.target)}
                              </span>
                            </div>
                            <div className="mt-0.5">
                              <Progress value={n.funded} max={n.target} tone="amber" />
                            </div>
                          </li>
                        ))}
                      </ul>
                      <button type="button" className="btn btn-amber mt-3" onClick={() => setDonateFor(donateFor === pet.id ? null : pet.id)}>
                        Sponsor an item (simulated)
                      </button>
                      {donateFor === pet.id && (
                        <DonateBox
                          pet={pet}
                          onDonate={async (itemId, amount, label) => {
                            const res = await donate(state, pet.id, itemId, amount, 'Judge (demo donor)')
                            commit(res.state)
                            setMsg(res.applied > 0 ? `Simulated donation of ${rm(res.applied)} for ${pet.name} · ${label} recorded in the ledger.` : `${pet.name}'s needs are already fully funded.`)
                          }}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          {msg && <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800">{msg}</p>}
        </div>

        <div className="space-y-5">
          <AddPetForm
            onAdd={(pet) => {
              commit({ ...state, pets: [...state.pets, pet] })
              setOpenId(pet.id)
              setMsg(`${pet.name} was added to the allocation pool.`)
            }}
          />
          <LongStayCard />
        </div>
      </div>
    </div>
  )
}

function DonateBox({ pet, onDonate }: { pet: Pet; onDonate: (itemId: string | undefined, amount: number, label: string) => Promise<void> }) {
  const openNeeds = pet.needs.filter((n) => n.target - n.funded > 0.009)
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
      <p className="text-xs font-semibold text-stone-700">Directed micro-donation · Simulated Transaction</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {ITEM_CATALOG.map((it) => {
          const match = openNeeds.find((n) => n.category === it.category)
          return (
            <button key={it.category} type="button" className="btn btn-secondary px-3 py-1.5 text-xs" onClick={() => void onDonate(match?.id, it.amount, it.label)}>
              {it.label} · {rm(it.amount)}
            </button>
          )
        })}
      </div>
      {openNeeds.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {openNeeds.map((n) => (
            <button
              key={n.id}
              type="button"
              className="btn btn-primary px-3 py-1.5 text-xs"
              onClick={() => void onDonate(n.id, Math.max(0, n.target - n.funded), `fill ${n.label}`)}
            >
              Fill {n.label} ({rm(Math.max(0, n.target - n.funded))})
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function AddPetForm({ onAdd }: { onAdd: (pet: Pet) => void }) {
  const [form, setForm] = useState<NewPetInput>(DEFAULT_FORM)
  const [photoMsg, setPhotoMsg] = useState<string | null>(null)
  const draft = useMemo(() => buildPetFromInput({ ...form, name: form.name || 'New pet' }), [form])
  const burden = useMemo(() => computeBurden(draft), [draft])
  const set = <K extends keyof NewPetInput>(k: K, v: NewPetInput[K]) => setForm((f) => ({ ...f, [k]: v }))
  const num = (v: string, fallback = 0) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : fallback
  }

  const tri = (k: 'vaccinated' | 'dewormed' | 'sterilized', label: string) => (
    <label className="block">
      <span className="label">{label}</span>
      <select className="input" value={form[k]} onChange={(e) => set(k, Number(e.target.value) as TriState)}>
        <option value={1}>Yes</option>
        <option value={2}>No</option>
        <option value={3}>Not sure</option>
      </select>
    </label>
  )

  return (
    <form
      className="card p-5"
      onSubmit={(e) => {
        e.preventDefault()
        onAdd(buildPetFromInput(form))
        setForm({ ...DEFAULT_FORM, name: '' })
      }}
    >
      <h3 className="font-bold">Add a pet waiting for adoption</h3>
      <p className="mt-1 text-xs text-stone-500">Judges can enter new parameters. The score, expected wait and goal update live; submitting adds the pet to the pool (saved in this browser).</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="col-span-2 block">
          <span className="label">Name</span>
          <input className="input" required value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kopi" />
        </label>
        <label className="block">
          <span className="label">Species</span>
          <select className="input" value={form.species} onChange={(e) => set('species', e.target.value as Pet['species'])}>
            <option>Dog</option>
            <option>Cat</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Breed</span>
          <input className="input" list="breed-list" value={form.breed} onChange={(e) => set('breed', e.target.value)} />
          <datalist id="breed-list">
            {LONGSTAY.breeds.filter((b) => b.type === (form.species === 'Dog' ? 1 : 2)).map((b) => <option key={b.id} value={b.name} />)}
          </datalist>
        </label>
        <label className="block">
          <span className="label">Age (months)</span>
          <input className="input" type="number" min={0} max={300} value={form.ageMonths} onChange={(e) => set('ageMonths', Math.max(0, num(e.target.value)))} />
        </label>
        <label className="block">
          <span className="label">Gender</span>
          <select className="input" value={form.gender} onChange={(e) => set('gender', e.target.value as Pet['gender'])}>
            <option>Female</option>
            <option>Male</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Health</span>
          <select className="input" value={form.health} onChange={(e) => set('health', Number(e.target.value) as HealthCode)}>
            <option value={1}>Healthy</option>
            <option value={2}>Minor injury</option>
            <option value={3}>Serious injury</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Days waiting</span>
          <input className="input" type="number" min={0} value={form.waitingDays} onChange={(e) => set('waitingDays', Math.max(0, num(e.target.value)))} />
        </label>
        {tri('vaccinated', 'Vaccinated')}
        {tri('dewormed', 'Dewormed')}
        {tri('sterilized', 'Sterilized')}
        <label className="block">
          <span className="label">Photo score (0–100)</span>
          <input className="input" type="number" min={0} max={100} value={form.photoScore} onChange={(e) => set('photoScore', Math.min(100, Math.max(0, num(e.target.value))))} />
        </label>
        <label className="block">
          <span className="label">Photo count</span>
          <input className="input" type="number" min={0} max={20} value={form.photoCount} onChange={(e) => set('photoCount', Math.max(0, num(e.target.value)))} />
        </label>
        <label className="block">
          <span className="label">Unfunded medical cost (RM)</span>
          <input className="input" type="number" min={0} value={form.medicalCost} onChange={(e) => set('medicalCost', Math.max(0, num(e.target.value)))} />
        </label>
        <label className="block">
          <span className="label">Food needed (weeks)</span>
          <input className="input" type="number" min={0} max={12} value={form.foodWeeks} onChange={(e) => set('foodWeeks', Math.max(0, num(e.target.value)))} />
        </label>
        <label className="block">
          <span className="label">Colour</span>
          <select className="input" value={form.color} onChange={(e) => set('color', Number(e.target.value))}>
            {LONGSTAY.colors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Adult size</span>
          <select className="input" value={form.maturitySize} onChange={(e) => set('maturitySize', Number(e.target.value))}>
            <option value={1}>Small</option>
            <option value={2}>Medium</option>
            <option value={3}>Large</option>
            <option value={4}>Extra large</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Fur length</span>
          <select className="input" value={form.furLength} onChange={(e) => set('furLength', Number(e.target.value))}>
            <option value={1}>Short</option>
            <option value={2}>Medium</option>
            <option value={3}>Long</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Pets in listing</span>
          <input className="input" type="number" min={1} max={20} value={form.quantity} onChange={(e) => set('quantity', Math.min(20, Math.max(1, num(e.target.value, 1))))} />
        </label>
        <label className="block">
          <span className="label">Adoption fee (RM)</span>
          <input className="input" type="number" min={0} value={form.fee} onChange={(e) => set('fee', Math.max(0, num(e.target.value)))} />
        </label>
        <div>
          <span className="label">Score a listing photo</span>
          <label className="btn btn-secondary w-full cursor-pointer text-xs">
            Upload photo
            <input
              type="file"
              accept="image/*"
              className="hidden"
              data-testid="pet-photo"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                setPhotoMsg('Scoring…')
                try {
                  const m = await analyzeImage(await fileToDataUrl(f))
                  set('photoScore', Math.round(m.photo.percentile))
                  setPhotoMsg(`${m.photo.mode === 'clean' ? 'Commercial-Clean model' : 'MobileNetV3 ONNX'}: Pawpularity ${(m.photo.pawpularity * 100).toFixed(1)}, percentile ${Math.round(m.photo.percentile)}`)
                } catch (err) {
                  setPhotoMsg(err instanceof Error ? err.message : 'Could not analyse this image.')
                }
              }}
            />
          </label>
          {photoMsg && <p className="mt-1 text-[11px] text-stone-500">{photoMsg}</p>}
          <div className="mt-2">
            <PhotoModeToggle compact />
          </div>
        </div>
        <label className="col-span-2 block">
          <span className="label">Rescuer / small shelter (synthetic)</span>
          <input className="input" value={form.rescuer} onChange={(e) => set('rescuer', e.target.value)} placeholder="Synthetic rescuer" />
        </label>
      </div>

      <div className="mt-4 rounded-xl bg-stone-50 p-3">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-stone-500">Live Care Burden Score</p>
            <p className="text-3xl font-bold text-teal-800">{burden.score.toFixed(1)}</p>
          </div>
          <div className="text-right text-xs text-stone-600">
            <p data-testid="live-risk">Long-stay risk <span className="font-semibold">{(burden.longStayRisk * 100).toFixed(1)}%</span></p>
            <p>{burden.expectedWait}</p>
            <p>
              Recommended goal <span className="font-semibold">{rm(burden.recommendedGoal)}</span>
            </p>
          </div>
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-stone-600">
          {burden.contributions.map((c) => (
            <li key={c.feature} className="flex justify-between">
              <span>{c.label}</span>
              <span className="tabular-nums">+{c.points.toFixed(1)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-stone-500">Needs: {draft.needs.map((n) => `${n.label} ${rm(n.target)}`).join(' · ') || 'none'}</p>
      </div>

      <button type="submit" className="btn btn-primary mt-4 w-full">
        Add to allocation pool
      </button>
    </form>
  )
}
