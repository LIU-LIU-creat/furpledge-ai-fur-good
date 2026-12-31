import m from '../data/model_metrics.json'
import type { PhotoPrediction } from '../lib/photoModel'
import { CLEAN_MODEL } from '../lib/photoModel'
import { setPhotoMode, usePhotoMode, type PhotoMode } from '../lib/photoMode'

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`

export function LongStayCard() {
  const a = m.longstay
  return (
    <div className="card p-4 text-xs leading-relaxed text-stone-600" data-testid="longstay-card">
      <p className="font-bold text-stone-800">Long-stay model · trained on real data</p>
      <p className="mt-1">
        Compact LightGBM predicting AdoptionSpeed = 4 (not adopted after 100 days), trained on {a.n.toLocaleString()} PetFinder.my Adoption Prediction listings and run in your browser.
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        <Metric k="OOF ROC-AUC" v={a.roc_auc.toFixed(3)} />
        <Metric k="PR-AUC" v={a.pr_auc.toFixed(3)} />
        <Metric k="Brier" v={a.brier.toFixed(3)} />
        <Metric k="Top-20% lift" v={`${a.top20_lift.toFixed(2)}×`} />
      </dl>
      <p className="mt-2">
        5-fold GroupKFold by RescuerID. Logistic baseline AUC {a.baseline_auc.toFixed(3)}. Expected-wait MAE {a.wait.mae_days.toFixed(1)} days (mean baseline {a.wait.baseline_mae_days.toFixed(1)}).
        Top signals: {a.topFeatures.slice(0, 4).map((f) => f[0]).join(', ')}.
      </p>
      <p className="mt-1 text-stone-500">Other burden weights are care-cost design assumptions, not fitted coefficients.</p>
    </div>
  )
}

const MODES: { id: PhotoMode; title: string; sub: string }[] = [
  { id: 'onnx', title: 'MobileNetV3 ONNX', sub: '5.15 MB · higher accuracy' },
  { id: 'clean', title: 'Commercial-Clean: Starter Data Only', sub: '~20 KB JSON · 0 external weights' },
]

/** Switch between the MobileNetV3 ONNX model and the commercial-clean handcrafted model. */
export function PhotoModeToggle({ compact = false }: { compact?: boolean }) {
  const mode = usePhotoMode()
  const c = CLEAN_MODEL.cv
  const p = m.photo
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-600" data-testid="photo-mode-toggle">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-stone-800">Photo model mode</p>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${mode === 'clean' ? 'bg-emerald-100 text-emerald-800' : 'bg-violet-100 text-violet-800'}`}
          data-testid="photo-mode-badge"
        >
          {mode === 'clean' ? 'MIT · starter data only · no ImageNet' : 'Apache-2.0 weights · ImageNet-pretrained'}
        </span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Photo model mode">
        {MODES.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            data-testid={`photo-mode-${o.id}`}
            onClick={() => setPhotoMode(o.id)}
            className={`rounded-lg border px-3 py-2 text-left transition ${mode === o.id ? 'border-teal-600 bg-teal-50 text-teal-900' : 'border-stone-200 hover:bg-stone-50'}`}
          >
            <span className="block font-semibold">{o.title}</span>
            <span className="block text-[11px] text-stone-500">{o.sub}</span>
          </button>
        ))}
      </div>
      {!compact && (
        <p className="mt-2" data-testid="photo-mode-metrics">
          {mode === 'clean' ? (
            <>
              Active: <strong>Commercial-Clean</strong> — 105 handcrafted colour, sharpness, composition and layout features + linear heads, trained only on{' '}
              {c.n.toLocaleString()} starter Pawpularity photos. 5-fold CV RMSE {c.rmse.toFixed(2)}, MAE {c.mae.toFixed(2)}, Spearman {c.spearman.toFixed(3)}, mean 12-flag AUC{' '}
              {c.mean_label_auc.toFixed(3)}. Runs instantly in plain TypeScript; no model download.
            </>
          ) : (
            <>
              Active: <strong>MobileNetV3 ONNX</strong> — frozen timm backbone (Apache-2.0; upstream pretraining on ImageNet) + linear heads. 5-fold CV RMSE{' '}
              {p.rmse.toFixed(2)}, MAE {p.mae.toFixed(2)}, Spearman {p.spearman.toFixed(3)}, mean 12-flag AUC{' '}
              {(p.labels.reduce((s, l) => s + l.auc, 0) / p.labels.length).toFixed(3)}.
            </>
          )}
        </p>
      )}
      <p className="mt-1 text-[11px] text-stone-500">The mode applies to the next photo you analyse.</p>
    </div>
  )
}

export function PhotoCard() {
  const p = m.photo
  const mode = usePhotoMode()
  if (mode === 'clean') {
    const c = CLEAN_MODEL.cv
    return (
      <div className="rounded-xl bg-emerald-50/70 p-3 text-xs leading-relaxed text-stone-600" data-testid="photo-card">
        <p className="font-bold text-stone-800">Photo model · Commercial-Clean (handcrafted features, starter data only)</p>
        <p className="mt-1">
          Ridge + 12 L2-logistic heads on 105 browser-reproducible handcrafted features, trained on {c.n.toLocaleString()} PetFinder.my Pawpularity photos with zero external weights.
          5-fold CV RMSE {c.rmse.toFixed(2)} (mean baseline {p.heuristic ? '20.59' : ''}), Spearman {c.spearman.toFixed(3)}. Mean composition-label AUC {c.mean_label_auc.toFixed(3)}.
        </p>
      </div>
    )
  }
  return (
    <div className="rounded-xl bg-violet-50/60 p-3 text-xs leading-relaxed text-stone-600" data-testid="photo-card">
      <p className="font-bold text-stone-800">Photo model · {p.backbone}</p>
      <p className="mt-1">
        Linear heads trained on {p.n.toLocaleString()} PetFinder.my Pawpularity photos. 5-fold CV RMSE {p.rmse.toFixed(2)} (heuristic {p.heuristic.rmse.toFixed(2)}), Spearman {p.spearman.toFixed(3)} (heuristic {p.heuristicRawSpearman.toFixed(3)}).
        Mean composition-label AUC {(p.labels.reduce((s, l) => s + l.auc, 0) / p.labels.length).toFixed(3)}.
      </p>
    </div>
  )
}

export function DuplicateCard() {
  const d = m.duplicate
  const h = d.heldout as Record<string, number>
  return (
    <div className="rounded-xl bg-stone-50 p-3 text-xs leading-relaxed text-stone-600" data-testid="duplicate-card">
      <p className="font-bold text-stone-800">Duplicate filter · calibrated on real photos</p>
      <p className="mt-1">
        Held-out benchmark ({d.testPhotos} photos, {d.negativePairs.toLocaleString()} negative pairs): mean TPR {pct(h['mean TPR'])} at FPR {pct(h.FPR, 3)}.
        Crop 20%: {pct(h['center crop 20%'])} · mirror: {pct(h['horizontal mirror'])} · JPEG q40: {pct(h['JPEG q40'])}.
      </p>
      <p className="mt-1 text-stone-500">
        Thresholds: dHash ≤ {d.config.dhash}, block hash ≤ {d.config.bhash}
        {d.config.cropDhash !== null ? `, crop branch ≤ ${d.config.cropDhash}/${d.config.cropBhash}` : ''}.
      </p>
    </div>
  )
}

export function PhotoReadout({ p }: { p: PhotoPrediction }) {
  return (
    <div className="grid grid-cols-3 gap-2 rounded-xl bg-violet-50/60 p-3 text-xs text-stone-600" data-testid="photo-readout">
      <Metric k="Predicted Pawpularity" v={`${(p.pawpularity * 100).toFixed(1)}/100`} />
      <Metric k="Appeal percentile" v={`${Math.round(p.percentile)} / 100`} />
      <Metric k="Inference" v={`${Math.round(p.ms)} ms`} />
      {p.petProb === null ? (
        <p className="col-span-3 text-stone-500" data-testid="photo-mode-used">Mode: Commercial-Clean (starter data only, no ImageNet weights) · plain TypeScript inference.</p>
      ) : (
        <p className="col-span-3 text-stone-500" data-testid="photo-mode-used">Mode: MobileNetV3 ONNX · dog/cat hint from the ImageNet head: {pct(p.petProb, 0)} (informational only, not used to block).</p>
      )}
    </div>
  )
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[11px] text-stone-500">{k}</dt>
      <dd className="font-bold tabular-nums text-stone-800">{v}</dd>
    </div>
  )
}
