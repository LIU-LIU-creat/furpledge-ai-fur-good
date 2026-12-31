import metrics from '../data/model_metrics.json'
import { boxResize, type Raster } from './pixels'
import { percentile } from './longstay'
import type { InferenceSession } from 'onnxruntime-web'
import { getPhotoMode, type PhotoMode } from './photoMode'
import hc from '../data/photo_handcrafted_model.json'
import { handcraftedFeatures } from './handcrafted'

/**
 * Photo appeal + composition model: frozen MobileNetV3-Small backbone (Apache-2.0)
 * with linear heads trained on PetFinder Pawpularity. Runs with onnxruntime-web (MIT).
 * The runtime and weights are fetched lazily on the first photo.
 */

export const MODEL_METRICS = metrics

export interface PhotoPrediction {
  /** Normalised Pawpularity 0-1. */
  pawpularity: number
  /** Percentile of this prediction among out-of-fold training predictions. */
  percentile: number
  labels: { name: string; prob: number; auc: number; prevalence: number; delta: number; level: 'low' | 'typical' | 'high' }[]
  /** ImageNet dog/cat probability; null in Commercial-Clean mode (no ImageNet head). */
  petProb: number | null
  raw: number[]
  ms: number
  /** Which model produced this prediction. */
  mode: PhotoMode
}

let sessionPromise: Promise<{ session: InferenceSession; ort: typeof import('onnxruntime-web') }> | null = null
export let photoLoadMs = 0

function loadSession() {
  if (!sessionPromise) {
    const t0 = performance.now()
    sessionPromise = (async () => {
      const ort = (await import('onnxruntime-web/wasm')) as unknown as typeof import('onnxruntime-web')
      ort.env.wasm.numThreads = 1
      const session = await ort.InferenceSession.create(new URL('./models/photo_model.onnx', document.baseURI).href, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
      photoLoadMs = performance.now() - t0
      return { session, ort }
    })()
    sessionPromise.catch(() => {
      sessionPromise = null
    })
  }
  return sessionPromise
}

export async function predictPhoto(src: Raster, mode: PhotoMode = getPhotoMode()): Promise<PhotoPrediction> {
  if (mode === 'clean') return predictPhotoClean(src)
  const { session, ort } = await loadSession()
  const t0 = performance.now()
  const S = metrics.photo.inputSize
  const rgb = boxResize(src, S, S)
  const n = S * S
  const x = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) {
    x[i] = rgb[3 * i]
    x[n + i] = rgb[3 * i + 1]
    x[2 * n + i] = rgb[3 * i + 2]
  }
  const res = await session.run({ image: new ort.Tensor('float32', x, [1, 3, S, S]) })
  const raw = Array.from(res.out.data as Float32Array)
  const ms = performance.now() - t0
  return {
    pawpularity: raw[0],
    percentile: percentile(metrics.photo.scoreQuantiles, raw[0]),
    labels: metrics.photo.labels.map((l, i) => {
      const prob = raw[1 + i]
      const level = prob < l.q[1] ? 'low' : prob > l.q[3] ? 'high' : 'typical'
      return { name: l.name, prob, auc: l.auc, prevalence: l.prevalence, delta: l.delta, level }
    }),
    petProb: raw[13],
    raw,
    ms,
    mode: 'onnx',
  }
}

export const CLEAN_MODEL = hc

/**
 * Commercial-Clean mode: 105 handcrafted features (identical to the notebook) +
 * Ridge (Pawpularity) and 12 L2-logistic heads, trained only on the starter Pawpularity photos.
 */
export function predictPhotoClean(src: Raster): PhotoPrediction {
  const t0 = performance.now()
  const { names, values } = handcraftedFeatures(src)
  if (names.length !== hc.features.length || names.some((n, i) => n !== hc.features[i])) {
    throw new Error('Handcrafted feature layout does not match the exported model.')
  }
  const raw = hc.weights.map((w, k) => {
    let z = hc.bias[k]
    for (let i = 0; i < w.length; i++) z += w[i] * values[i]
    return k === 0 ? z : 1 / (1 + Math.exp(-z))
  })
  const ms = performance.now() - t0
  return {
    pawpularity: raw[0],
    percentile: percentile(hc.scoreQuantiles, raw[0]),
    labels: hc.labels.map((l, i) => {
      const prob = raw[1 + i]
      const level = prob < l.q[1] ? 'low' : prob > l.q[3] ? 'high' : 'typical'
      return { name: l.name, prob, auc: l.auc, prevalence: l.prevalence, delta: l.delta, level }
    }),
    petProb: null,
    raw,
    ms,
    mode: 'clean',
  }
}

export function labelProb(p: PhotoPrediction, name: string): number {
  return p.labels.find((l) => l.name === name)?.prob ?? 0
}
