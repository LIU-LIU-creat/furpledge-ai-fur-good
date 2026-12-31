import { useEffect, useMemo, useState } from 'react'
import { generateCopy, LANG_LABEL, type Lang } from '../lib/copy'
import { DEMO_SAMPLES } from '../lib/samples'
import { computeBurden } from '../lib/burden'
import { analyzeImage, fileToDataUrl, labelScore, type ImageMetrics } from '../lib/vision'
import { PhotoCard, PhotoModeToggle, PhotoReadout } from '../components/ModelCard'
import type { AppState } from '../types'
import { Badge, CopyButton, PetAvatar, Progress, ScoreBar, SectionTitle, SyntheticBadge, rm } from '../components/ui'

interface Props {
  state: AppState
}

interface Dim {
  key: string
  label: string
  value: number
  hint: string
  advice: string
  flag: boolean
}

const ADVICE: Record<string, { label: string; good: boolean; advice: string }> = {
  Eyes: { label: 'Eyes visible', good: true, advice: 'Shoot at eye level and catch the eyes looking toward the camera.' },
  Face: { label: 'Face clearly visible', good: true, advice: 'Face the pet so its face is clearly in view.' },
  Near: { label: 'Pet fills the frame', good: true, advice: 'Move closer so the pet fills more of the frame.' },
  'Subject Focus': { label: 'Subject in focus', good: true, advice: 'Keep the pet sharp and let the background soften.' },
  Action: { label: 'Action / play', good: true, advice: 'A playful moment can add personality.' },
  Accessory: { label: 'Accessory', good: true, advice: 'A simple accessory is optional; keep it natural.' },
  Group: { label: 'Single pet', good: false, advice: 'Photograph one pet at a time for the cover image.' },
  Collage: { label: 'Not a collage', good: false, advice: 'Use a single photo instead of a collage.' },
  Human: { label: 'No people in frame', good: false, advice: 'Keep people out of the frame.' },
  Occlusion: { label: 'Unobstructed view', good: false, advice: 'Remove cages, bars or objects blocking the pet.' },
  Info: { label: 'No text overlay', good: false, advice: 'Avoid text, stickers or watermarks on the photo.' },
  Blur: { label: 'Not blurred', good: false, advice: 'Hold steady, tap to focus, and avoid digital zoom.' },
}

/** Diagnose with the trained photo model's 12 composition heads. */
function diagnose(m: ImageMetrics): { dims: Dim[]; score: number } {
  const dims = m.photo.labels.map((l) => {
    const a = ADVICE[l.name]
    const s = labelScore(m.photo, l.name)
    return {
      key: l.name,
      label: a.label,
      value: Math.round(a.good ? s : 100 - s),
      hint: `${l.name}: ${Math.round(l.prob * 100)}% probability · CV AUC ${l.auc.toFixed(2)}`,
      advice: a.advice,
      flag: a.good ? s < 25 && l.prob < 0.6 : s > 75 && l.prob >= 0.3,
    }
  })
  return { dims, score: Math.round(m.photo.percentile) }
}

export default function ToolkitPage({ state }: Props) {
  const [src, setSrc] = useState<string | null>(null)
  const [metrics, setMetrics] = useState<ImageMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [samples, setSamples] = useState<{ id: string; label: string; src: string }[]>([])
  const [petId, setPetId] = useState(state.pets[0]?.id ?? '')
  const [lang, setLang] = useState<Lang>('en')

  useEffect(() => {
    setSamples(DEMO_SAMPLES.map((s) => ({ id: s.id, label: s.label, src: s.make() })))
  }, [])

  const pet = state.pets.find((p) => p.id === petId) ?? state.pets[0]
  const copy = useMemo(() => (pet ? generateCopy(pet, lang) : null), [pet, lang])
  const burden = pet ? computeBurden(pet) : null
  const diag = metrics ? diagnose(metrics) : null

  const analyse = async (s: string) => {
    setError(null)
    setSrc(s)
    setBusy(true)
    setMetrics(null)
    try {
      setMetrics(await analyzeImage(s))
    } catch (e) {
      setMetrics(null)
      setError(e instanceof Error ? e.message : 'Could not analyse this image.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <SectionTitle
        eyebrow="Rescuer toolkit"
        title="Better listing photos and ready-to-share appeals, in three languages."
        desc="Most rescuers pay for food and vet care themselves and have little time for fundraising. The toolkit diagnoses a listing photo in the browser and drafts an English, Bahasa Melayu and 中文 appeal from the pet profile."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold">Photo quality diagnosis</h3>
            <Badge tone="violet">Trained Pawpularity model</Badge>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="btn btn-primary cursor-pointer">
              Upload listing photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (f) await analyse(await fileToDataUrl(f))
                  e.target.value = ''
                }}
              />
            </label>
            {samples.map((s) => (
              <button key={s.id} type="button" onClick={() => void analyse(s.src)} className="h-12 w-12 overflow-hidden rounded-lg border border-stone-200 hover:border-teal-500" title={s.label}>
                <img src={s.src} alt={s.label} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          {busy && <p className="mt-3 text-sm text-stone-500">Running the photo model in your browser…</p>}
          {src && (
            <div className="mt-4 grid gap-4 sm:grid-cols-[160px_1fr]">
              <img src={src} alt="Listing under review" className="w-full rounded-xl border border-stone-200 object-cover" />
              {diag && metrics && (
                <div>
                  <div className="flex items-baseline justify-between">
                    <p className="text-sm font-semibold text-stone-700">Listing photo score</p>
                    <p className="text-3xl font-bold text-teal-800">{diag.score}/100</p>
                  </div>
                  <p className="text-xs text-stone-500">
                    {metrics.width}×{metrics.height}px · score = percentile among training photos
                  </p>
                  <div className="mt-2">
                    <PhotoReadout p={metrics.photo} />
                  </div>
                </div>
              )}
            </div>
          )}
          {diag && (
            <div className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                {diag.dims.map((d) => (
                  <ScoreBar key={d.key} label={d.label} value={d.value} hint={d.hint} />
                ))}
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-xs font-bold uppercase text-amber-800">Suggested improvements</p>
                <ul className="mt-1 space-y-1 text-sm text-stone-700">
                  {[...diag.dims]
                    .filter((d) => d.flag && d.key !== 'Accessory' && d.key !== 'Action')
                    .sort((a, b) => a.value - b.value)
                    .slice(0, 4)
                    .map((d) => (
                      <li key={d.key}>• {d.advice}</li>
                    ))}
                  {!diag.dims.some((d) => d.flag && d.key !== 'Accessory' && d.key !== 'Action') && <li>• No strong composition issues found by the model.</li>}
                </ul>
              </div>
            </div>
          )}
          {diag && <p className="mt-3 text-xs text-stone-500">Bars show where this photo sits relative to training photos for each composition attribute. In the training data these attributes are only weakly linked to the Pawpularity score, so treat the tips as framing guidance.</p>}
          <div className="mt-4 space-y-2">
            <PhotoModeToggle />
            <PhotoCard />
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold">Fundraising copy generator</h3>
            <Badge tone="teal">Template-based · no paid LLM</Badge>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">Pet</span>
              <select className="input" value={pet?.id ?? ''} onChange={(e) => setPetId(e.target.value)}>
                {state.pets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.species}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span className="label">Language</span>
              <div className="flex gap-1 rounded-xl bg-stone-100 p-1">
                {(Object.keys(LANG_LABEL) as Lang[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLang(l)}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${lang === l ? 'bg-white text-teal-800 shadow-sm' : 'text-stone-600'}`}
                  >
                    {LANG_LABEL[l]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {pet && burden && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-stone-50 p-3">
              <PetAvatar pet={pet} size={48} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-bold">{pet.name}</p>
                  <SyntheticBadge compact />
                </div>
                <p className="text-xs text-stone-500">
                  Burden {burden.score.toFixed(1)} · {burden.expectedWait} · gap {rm(burden.remainingGap)} of {rm(burden.recommendedGoal)}
                </p>
                <div className="mt-1">
                  <Progress value={burden.recommendedGoal - burden.remainingGap} max={burden.recommendedGoal} />
                </div>
              </div>
            </div>
          )}

          {copy && (
            <div className="mt-4 space-y-3">
              {(
                [
                  ['Fundraising story', copy.story],
                  ['WhatsApp message', copy.whatsapp],
                  ['Social post', copy.social],
                ] as const
              ).map(([title, text]) => (
                <div key={title} className="rounded-xl border border-stone-200 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <p className="text-xs font-bold uppercase text-stone-500">{title}</p>
                    <CopyButton text={text} />
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-stone-800" lang={lang}>
                    {text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
