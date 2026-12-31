import { useEffect, useMemo, useRef, useState } from 'react'
import { DEMO_SAMPLES } from '../lib/samples'
import { processCheck, approvedToday, localDay, simulateYesterday, sponsorSpent, type CheckOutcome } from '../lib/store'
import { CHALLENGES, analyzeImage, fileToDataUrl, getVisionEngine, thumbnail, type ImageMetrics } from '../lib/vision'
import { renderShareCard, shareText, type CardData } from '../lib/card'
import type { AppState, CheckLog, CheckStatus } from '../types'
import { Badge, CopyButton, ScoreBar, SectionTitle, SyntheticBadge, rm } from '../components/ui'
import { DuplicateCard, PhotoCard, PhotoModeToggle, PhotoReadout } from '../components/ModelCard'

interface Props {
  state: AppState
  commit: (s: AppState) => void
}

interface Preview {
  src: string
  source: string
}

const STATUS_TONE: Record<CheckStatus, 'teal' | 'rose' | 'amber' | 'violet' | 'stone'> = {
  approved: 'teal',
  duplicate: 'rose',
  low_quality: 'amber',
  challenge_mismatch: 'violet',
  daily_cap: 'rose',
  budget_exhausted: 'stone',
}

const STATUS_LABEL: Record<CheckStatus, string> = {
  approved: 'Approved',
  duplicate: 'Blocked · duplicate',
  low_quality: 'Blocked · low quality',
  challenge_mismatch: 'Blocked · challenge fit',
  daily_cap: 'Blocked · daily cap',
  budget_exhausted: 'Blocked · budget',
}

export default function ChallengePage({ state, commit }: Props) {
  const [challengeIdx, setChallengeIdx] = useState(() => new Date().getDate() % CHALLENGES.length)
  const challenge = CHALLENGES[challengeIdx]
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<(CheckOutcome & { metrics: ImageMetrics; notes: string[] }) | null>(null)
  const [card, setCard] = useState<{ url: string; data: CardData } | null>(null)
  const [samples, setSamples] = useState<{ id: string; label: string; hint: string; src: string }[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSamples(DEMO_SAMPLES.map((s) => ({ id: s.id, label: s.label, hint: s.hint, src: s.make() })))
  }, [])

  const today = localDay()
  const approvedCount = approvedToday(state.checks, today)
  const budgetLeft = Math.max(0, state.sponsor.campaignBudget - sponsorSpent(state.ledger))

  const run = async (src: string, source: string) => {
    setBusy(true)
    setError(null)
    setCard(null)
    setPreview({ src, source })
    try {
      const metrics = await analyzeImage(src)
      const engine = await getVisionEngine()
      const verdict = engine.evaluate(metrics, challenge, state.sponsor.minQuality)
      let thumb: string | undefined
      try {
        thumb = await thumbnail(src)
      } catch {
        thumb = undefined
      }
      const res = await processCheck(state, {
        source,
        challengeId: challenge.id,
        challengeTitle: challenge.title,
        dhash: metrics.dhash,
        dhashMirror: metrics.dhashMirror,
        bhash: metrics.bhash,
        bhashMirror: metrics.bhashMirror,
        crop: metrics.crop,
        width: metrics.width,
        height: metrics.height,
        scores: verdict.scores,
        qualityPass: verdict.qualityPass,
        qualityNotes: verdict.notes,
        engine: verdict.engineLabel,
        thumbnail: thumb,
        nearest: () => null,
      })
      commit(res.state)
      setOutcome({ ...res, metrics, notes: verdict.notes })
      if (res.log.status === 'approved') {
        const data: CardData = {
          log: res.log,
          photo: src,
          streak: res.state.user.streak,
          points: res.state.user.points,
          shares: res.shares,
          brand: res.state.sponsor.brandName,
        }
        const url = await renderShareCard(data)
        setCard({ url, data })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not analyse this image.')
    } finally {
      setBusy(false)
    }
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file (JPG, PNG, WebP).')
      return
    }
    const src = await fileToDataUrl(file)
    await run(src, `Upload · ${file.name}`)
  }

  const log = outcome?.log
  const groupedShares = useMemo(() => {
    if (!outcome) return []
    const m = new Map<string, { amount: number; items: string[] }>()
    for (const s of outcome.shares) {
      const g = m.get(s.petName) ?? { amount: 0, items: [] }
      g.amount += s.amount
      g.items.push(`${s.itemLabel} ${rm(s.amount)}`)
      m.set(s.petName, g)
    }
    return [...m.entries()].sort((a, b) => b[1].amount - a[1].amount)
  }, [outcome])

  return (
    <div>
      <SectionTitle
        eyebrow="Daily challenge"
        title="Snap your pet. Unlock sponsorship for rescues."
        desc="Pet owners complete a light daily photo challenge. Your photo is checked entirely in your browser (it is never uploaded), and every verified check-in unlocks a simulated brand contribution that is allocated to the rescue pets with the highest care burden."
      />

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5">
          <div className="card overflow-hidden">
            <div className="bg-gradient-to-br from-teal-700 to-teal-900 p-5 text-white">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-teal-100">Today's challenge</p>
                  <h2 className="mt-1 text-2xl font-bold">
                    <span aria-hidden>{challenge.emoji}</span> {challenge.title}
                  </h2>
                  <p className="mt-1 text-sm text-teal-50">{challenge.prompt}</p>
                  <p className="mt-2 text-xs text-teal-100">Tip: {challenge.tip}</p>
                </div>
                <div className="rounded-xl bg-white/10 px-3 py-2 text-right">
                  <p className="text-xs text-teal-100">Sponsor unlocks</p>
                  <p className="text-xl font-bold">{rm(state.sponsor.amountPerCheckin)}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {CHALLENGES.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setChallengeIdx(i)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${i === challengeIdx ? 'bg-amber-300 text-stone-900' : 'bg-white/10 text-white hover:bg-white/20'}`}
                  >
                    {c.emoji} {c.title}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5">
              <div
                className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50 p-6 text-center"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  void onFile(e.dataTransfer.files?.[0])
                }}
              >
                {preview ? (
                  <img src={preview.src} alt="Selected pet" className="max-h-72 rounded-xl object-contain shadow" />
                ) : (
                  <>
                    <div className="text-4xl" aria-hidden>📷</div>
                    <p className="mt-2 font-semibold text-stone-800">Upload any pet photo</p>
                    <p className="text-sm text-stone-500">Drag & drop, or choose a file. Judges can test with new images.</p>
                  </>
                )}
                {preview && <p className="mt-2 text-xs text-stone-500">{preview.source}</p>}
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}>
                    {busy ? 'Analysing…' : 'Upload a photo'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void onFile(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                </div>
              </div>

              <div className="mt-5">
                <p className="label">Or try a demo sample (CC0 photos)</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {samples.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void run(s.src, `Demo sample · ${s.label}`)}
                      className="group overflow-hidden rounded-xl border border-stone-200 bg-white text-left transition hover:border-teal-500 hover:shadow"
                    >
                      <img src={s.src} alt={s.label} className="aspect-square w-full object-cover" />
                      <div className="p-1.5">
                        <p className="truncate text-[11px] font-semibold text-stone-800">{s.label}</p>
                        <p className="text-[10px] text-stone-500">{s.hint}</p>
                      </div>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-stone-500">Anti-abuse demo: click the same passing sample twice. The second click is blocked as a duplicate.</p>
              </div>
              {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="card p-4">
              <p className="text-xs font-semibold uppercase text-stone-500">Streak</p>
              <p className="text-2xl font-bold">🔥 {state.user.streak}</p>
              <button type="button" className="mt-1 text-[11px] text-teal-700 underline" onClick={() => commit(simulateYesterday(state))}>
                Demo: set last check-in to yesterday
              </button>
            </div>
            <div className="card p-4">
              <p className="text-xs font-semibold uppercase text-stone-500">Guardian points</p>
              <p className="text-2xl font-bold">⭐ {state.user.points}</p>
              <p className="text-[11px] text-stone-500">{state.user.approvedTotal} approved check-ins</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-semibold uppercase text-stone-500">Today</p>
              <p className="text-2xl font-bold">
                {approvedCount}/{state.sponsor.dailyCapPerUser}
              </p>
              <p className="text-[11px] text-stone-500">Budget left {rm(budgetLeft)}</p>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-stone-900">Verification result</h3>
              <Badge tone="violet">Trained ONNX model · on-device</Badge>
            </div>
            {!outcome || !log ? (
              <p className="mt-3 text-sm text-stone-500">Upload a photo or pick a sample to see the per-item diagnosis, duplicate check and anti-abuse decision.</p>
            ) : (
              <div className="mt-3 space-y-4">
                <div className={`rounded-xl p-3 ${log.status === 'approved' ? 'bg-teal-50' : 'bg-rose-50'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={STATUS_TONE[log.status]}>{STATUS_LABEL[log.status]}</Badge>
                    <span className="text-2xl font-bold tabular-nums">{log.scores.overall}/100</span>
                  </div>
                  <p className="mt-2 text-sm text-stone-700">{log.reason}</p>
                  {log.status === 'approved' && (
                    <p className="mt-1 text-sm font-semibold text-teal-800">
                      {rm(log.amount)} simulated sponsorship added to the pool and allocated.
                    </p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <ScoreBar label="Sharpness" value={log.scores.sharpness} hint={`Laplacian variance ${outcome.metrics.laplacianVariance.toFixed(0)}`} />
                  <ScoreBar label="Exposure" value={log.scores.exposure} hint={`Mean brightness ${outcome.metrics.brightness.toFixed(0)}/255`} />
                  <ScoreBar label="Contrast" value={log.scores.contrast} hint={`Luminance std-dev ${outcome.metrics.contrast.toFixed(0)}`} />
                  <ScoreBar label="Composition" value={log.scores.composition} hint="From the model's composition labels" />
                  <ScoreBar label="Resolution" value={log.scores.resolution} hint={`${log.width}×${log.height}px · aspect ${outcome.metrics.aspect.toFixed(2)}`} />
                  <ScoreBar label="Challenge fit" value={log.scores.challengeFit} hint={log.challengeTitle} />
                </div>

                <PhotoReadout p={outcome.metrics.photo} />

                <ul className="space-y-1 text-sm text-stone-700">
                  {outcome.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>

                <dl className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">
                  <div>
                    <dt className="font-semibold text-stone-500">dHash</dt>
                    <dd className="font-mono">{log.dhash}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-stone-500">Nearest approved hash</dt>
                    <dd>{log.nearestDistance === null ? 'No approved photos yet' : `${log.nearestDistance} bits`}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="font-semibold text-stone-500">Engine</dt>
                    <dd>{log.engine}. Overall score blends measured sharpness/exposure with the model's appeal and composition predictions.</dd>
                  </div>
                </dl>

                {log.status === 'approved' && groupedShares.length > 0 && (
                  <div>
                    <p className="label">Where this {rm(log.amount)} went</p>
                    <ul className="space-y-1 text-sm">
                      {groupedShares.map(([name, g]) => (
                        <li key={name} className="flex justify-between gap-3 rounded-lg bg-stone-50 px-3 py-1.5">
                          <span>
                            <span className="font-semibold">{name}</span> <span className="text-stone-500">· {g.items.join(', ')}</span>
                          </span>
                          <span className="font-semibold tabular-nums">{rm(g.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <div className="mt-4 space-y-2">
              <PhotoModeToggle />
              <PhotoCard />
              <DuplicateCard />
            </div>
          </div>

          {card && (
            <div className="card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold">Share card</h3>
                <SyntheticBadge compact />
              </div>
              <img src={card.url} alt="FurPledge check-in share card" className="mt-3 w-full max-w-xs rounded-xl shadow" />
              <div className="mt-3 flex flex-wrap gap-2">
                <a className="btn btn-primary" href={card.url} download="furpledge-checkin.png">
                  Download card
                </a>
                <CopyButton text={shareText(card.data)} label="Copy share text" />
              </div>
            </div>
          )}
        </div>
      </div>

      <AntiAbuseLog checks={state.checks} />
    </div>
  )
}

function AntiAbuseLog({ checks }: { checks: CheckLog[] }) {
  const blocked = checks.filter((c) => c.status !== 'approved').length
  return (
    <div className="card mt-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 p-4">
        <div>
          <h3 className="font-bold">Anti-abuse log</h3>
          <p className="text-xs text-stone-500">
            Rules: duplicate dHash (incl. mirrored) · shorter side &lt; 200 px or quality below minimum · challenge fit &lt; 35 · daily cap per device · campaign budget.
          </p>
        </div>
        <div className="flex gap-2">
          <Badge>{checks.length} checks</Badge>
          <Badge tone="rose">{blocked} blocked</Badge>
        </div>
      </div>
      {checks.length === 0 ? (
        <p className="p-4 text-sm text-stone-500">No checks yet. Try the samples above.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-2">Time</th>
                <th className="px-4 py-2">Photo</th>
                <th className="px-4 py-2">Source</th>
                <th className="px-4 py-2">Decision</th>
                <th className="px-4 py-2">Score</th>
                <th className="px-4 py-2">dHash dist.</th>
                <th className="px-4 py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {checks.slice(0, 30).map((c) => (
                <tr key={c.id} className="border-t border-stone-100 align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-stone-500">{new Date(c.timestamp).toLocaleTimeString('en-GB')}</td>
                  <td className="px-4 py-2">{c.thumbnail ? <img src={c.thumbnail} alt="" className="h-10 w-10 rounded-lg object-cover" /> : '—'}</td>
                  <td className="px-4 py-2 text-xs">{c.source}</td>
                  <td className="px-4 py-2">
                    <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                  </td>
                  <td className="px-4 py-2 tabular-nums">{c.scores.overall}</td>
                  <td className="px-4 py-2 tabular-nums">{c.nearestDistance ?? '—'}</td>
                  <td className="max-w-md px-4 py-2 text-xs text-stone-600">{c.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
