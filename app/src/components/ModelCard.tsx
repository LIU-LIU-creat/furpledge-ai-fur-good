import m from '../data/model_metrics.json'
import type { PhotoPrediction } from '../lib/photoModel'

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

export function PhotoCard() {
  const p = m.photo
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
      <p className="col-span-3 text-stone-500">Dog/cat hint from the ImageNet head: {pct(p.petProb, 0)} (informational only, not used to block).</p>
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
