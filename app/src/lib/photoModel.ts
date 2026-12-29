import metrics from '../data/model_metrics.json'
import { boxResize, type Raster } from './pixels'
import { percentile } from './longstay'
import type { InferenceSession } from 'onnxruntime-web'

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
  petProb: number
  raw: number[]
  ms: number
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

export async function predictPhoto(src: Raster): Promise<PhotoPrediction> {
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
  }
}

export function labelProb(p: PhotoPrediction, name: string): number {
  return p.labels.find((l) => l.name === name)?.prob ?? 0
}
