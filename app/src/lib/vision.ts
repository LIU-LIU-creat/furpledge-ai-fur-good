import type { CheckScores } from '../types'
import metricsCfg from '../data/model_metrics.json'
import { centerCrop, hashRaster, readRaster, type HashSet } from './pixels'
import { CLEAN_MODEL, labelProb, predictPhoto, type PhotoPrediction } from './photoModel'

/**
 * Client-side photo analysis.
 *
 * Hashes and the model input use the same deterministic resize as the training
 * notebook. Appeal and composition come from the trained ONNX photo model;
 * sharpness, exposure and contrast remain direct pixel measurements.
 * Nothing is uploaded: the image never leaves the browser.
 */

export interface ImageMetrics {
  width: number
  height: number
  aspect: number
  dhash: string
  dhashMirror: string
  /** 16x16 median hash (256 bits, hex). More stable than dHash under resizing and recompression. */
  bhash: string
  bhashMirror: string
  /** Variance of the Laplacian on a 256px grayscale copy. Higher = sharper. */
  laplacianVariance: number
  /** Mean luminance 0-255. */
  brightness: number
  /** Std-dev of luminance. */
  contrast: number
  clippedDark: number
  clippedBright: number
  /** Share of edge energy inside the central region, 0-1. */
  centerEnergy: number
  /** Share of pixels that look like flat background, 0-1. */
  backgroundUniformity: number
  /** Colourfulness (Hasler-Süsstrunk), roughly 0-100+. */
  colorfulness: number
  crop: HashSet
  photo: PhotoPrediction
}

export interface Challenge {
  id: string
  title: string
  prompt: string
  tip: string
  emoji: string
}

export const CHALLENGES: Challenge[] = [
  {
    id: 'sunny-portrait',
    title: 'Sunny portrait',
    prompt: 'Share a bright, well-lit portrait of your pet looking at the camera.',
    tip: 'Face a window, keep your pet centred, and tap to focus.',
    emoji: '☀️',
  },
  {
    id: 'close-up',
    title: 'Close-up details',
    prompt: 'Get close: paws, whiskers, or a nose filling the frame.',
    tip: 'Move closer instead of zooming, and hold steady for sharp detail.',
    emoji: '🐾',
  },
  {
    id: 'playtime',
    title: 'Playtime action',
    prompt: 'Catch your pet mid-play with a toy or zoomies.',
    tip: 'Use burst mode in good light so the action stays sharp.',
    emoji: '🎾',
  },
  {
    id: 'cozy',
    title: 'Cozy nap',
    prompt: 'A calm photo of your pet resting in their favourite spot.',
    tip: 'Avoid very dark rooms; soft daylight keeps fur detail visible.',
    emoji: '😴',
  },
]

export interface EngineVerdict {
  engineId: string
  engineLabel: string
  isHeuristic: boolean
  scores: CheckScores
  qualityPass: boolean
  notes: string[]
}

export interface VisionEngine {
  id: string
  label: string
  isHeuristic: boolean
  evaluate(metrics: ImageMetrics, challenge: Challenge, minQuality: number): EngineVerdict
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const r0 = (x: number) => Math.round(x)

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode this image. Please use JPG, PNG or WebP.'))
    img.src = src
  })
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read the file.'))
    reader.readAsDataURL(file)
  })
}

function drawScaled(img: HTMLImageElement, w: number, h: number, mirror = false): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (mirror) {
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(img, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

function gray(data: ImageData): Float32Array {
  const g = new Float32Array(data.width * data.height)
  const d = data.data
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    g[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  }
  return g
}

export function hammingDistance(a: string, b: string): number {
  if (a.length !== b.length) return 64
  let dist = 0
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (x) {
      dist += x & 1
      x >>= 1
    }
  }
  return dist
}

export async function analyzeImage(src: string): Promise<ImageMetrics> {
  const img = await loadImage(src)
  const width = img.naturalWidth
  const height = img.naturalHeight
  if (!width || !height) throw new Error('This image has no readable size.')

  const raster = readRaster(img)
  const { dhash, dhashMirror, bhash, bhashMirror } = hashRaster(raster)
  const crop = hashRaster(centerCrop(raster, metricsCfg.duplicate.config.cropPct))
  const photo = await predictPhoto(raster)

  // Analysis copy: longest side 256px, keep aspect ratio.
  const scale = 256 / Math.max(width, height)
  const w = Math.max(8, Math.round(width * Math.min(1, scale) * (scale > 1 ? Math.min(scale, 2) : 1)))
  const h = Math.max(8, Math.round(height * Math.min(1, scale) * (scale > 1 ? Math.min(scale, 2) : 1)))
  const data = drawScaled(img, w, h)
  const g = gray(data)

  let sum = 0
  let dark = 0
  let bright = 0
  for (let i = 0; i < g.length; i++) {
    sum += g[i]
    if (g[i] < 16) dark++
    if (g[i] > 240) bright++
  }
  const brightness = sum / g.length
  let varSum = 0
  for (let i = 0; i < g.length; i++) varSum += (g[i] - brightness) ** 2
  const contrast = Math.sqrt(varSum / g.length)

  // Laplacian variance
  let lapSum = 0
  let lapSq = 0
  let n = 0
  const edge = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const lap = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i]
      lapSum += lap
      lapSq += lap * lap
      edge[i] = Math.abs(lap)
      n++
    }
  }
  const lapMean = n ? lapSum / n : 0
  const laplacianVariance = n ? lapSq / n - lapMean * lapMean : 0

  // Centre energy: central 60% box.
  let totalEdge = 0
  let centerEdge = 0
  const x0 = w * 0.2
  const x1 = w * 0.8
  const y0 = h * 0.2
  const y1 = h * 0.8
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const e = edge[y * w + x]
      totalEdge += e
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) centerEdge += e
    }
  }
  const centerEnergy = totalEdge > 0 ? centerEdge / totalEdge : 0

  // Background uniformity: border band pixels close to the median border luminance.
  const border: number[] = []
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.08))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < band || y < band || x >= w - band || y >= h - band) border.push(g[y * w + x])
    }
  }
  border.sort((a, b) => a - b)
  const median = border[Math.floor(border.length / 2)] ?? 128
  let uniform = 0
  for (const v of border) if (Math.abs(v - median) < 14) uniform++
  const backgroundUniformity = border.length ? uniform / border.length : 0

  // Colourfulness
  const d = data.data
  let rgSum = 0
  let ybSum = 0
  let rgSq = 0
  let ybSq = 0
  const px = d.length / 4
  for (let i = 0; i < d.length; i += 4) {
    const rg = d[i] - d[i + 1]
    const yb = 0.5 * (d[i] + d[i + 1]) - d[i + 2]
    rgSum += rg
    ybSum += yb
    rgSq += rg * rg
    ybSq += yb * yb
  }
  const rgMean = rgSum / px
  const ybMean = ybSum / px
  const rgStd = Math.sqrt(Math.max(0, rgSq / px - rgMean * rgMean))
  const ybStd = Math.sqrt(Math.max(0, ybSq / px - ybMean * ybMean))
  const colorfulness = Math.sqrt(rgStd ** 2 + ybStd ** 2) + 0.3 * Math.sqrt(rgMean ** 2 + ybMean ** 2)

  return {
    width,
    height,
    aspect: width / height,
    dhash,
    dhashMirror,
    bhash,
    bhashMirror,
    laplacianVariance,
    brightness,
    contrast,
    clippedDark: dark / g.length,
    clippedBright: bright / g.length,
    centerEnergy,
    backgroundUniformity,
    colorfulness,
    crop,
    photo,
  }
}

/** Map Laplacian variance to 0-100 with a log curve calibrated on the demo samples. */
export function sharpnessScore(lapVar: number): number {
  const s = (Math.log10(Math.max(1, lapVar)) - 1.0) / (3.2 - 1.0)
  return r0(clamp01(s) * 100)
}

export function exposureScore(m: ImageMetrics): number {
  const ideal = 128
  const dist = Math.abs(m.brightness - ideal) / ideal
  const clip = m.clippedDark + m.clippedBright
  return r0(clamp01(1 - dist * 0.9 - clip * 1.2) * 100)
}

export function contrastScore(m: ImageMetrics): number {
  return r0(clamp01((m.contrast - 12) / (60 - 12)) * 100)
}

export function compositionScore(m: ImageMetrics): number {
  // Central 60% box covers 36% of the area; random energy would give ~0.36.
  const centre = clamp01((m.centerEnergy - 0.3) / (0.75 - 0.3))
  const aspectPenalty = m.aspect > 2.2 || m.aspect < 0.45 ? 0.25 : m.aspect > 1.9 || m.aspect < 0.52 ? 0.1 : 0
  return r0(clamp01(centre * 0.8 + m.backgroundUniformity * 0.2 - aspectPenalty) * 100)
}

export function resolutionScore(m: ImageMetrics): number {
  const minSide = Math.min(m.width, m.height)
  return r0(clamp01((minSide - 120) / (720 - 120)) * 100)
}

/** How far a label probability sits above/below its typical range, mapped to 0-100. */
export function labelScore(p: PhotoPrediction, name: string): number {
  // Percentile anchors come from the active model's own out-of-fold predictions.
  const table = p.mode === 'clean' ? CLEAN_MODEL.labels : metricsCfg.photo.labels
  const cfg = table.find((l) => l.name === name)!
  const prob = labelProb(p, name)
  const q = cfg.q // 10, 25, 50, 75, 90th percentiles of out-of-fold predictions
  const pts = [10, 25, 50, 75, 90]
  if (prob <= q[0]) return (10 * prob) / (q[0] || 1)
  if (prob >= q[4]) return 90 + (10 * (prob - q[4])) / (1 - q[4] || 1)
  for (let i = 1; i < 5; i++) if (prob <= q[i]) return pts[i - 1] + ((pts[i] - pts[i - 1]) * (prob - q[i - 1])) / (q[i] - q[i - 1] || 1)
  return 50
}

/** Composition quality from the model's label heads. */
export function modelComposition(p: PhotoPrediction): number {
  const good = (labelScore(p, 'Eyes') + labelScore(p, 'Face') + labelScore(p, 'Near') + labelScore(p, 'Subject Focus')) / 4
  const bad = (labelScore(p, 'Occlusion') + labelScore(p, 'Collage') + labelScore(p, 'Info') + labelScore(p, 'Human')) / 4
  return r0(clamp01((0.5 * good + 0.5 * (100 - bad)) / 100) * 100)
}

function challengeFit(p: PhotoPrediction, challenge: Challenge, s: { sharpness: number; exposure: number }): number {
  const L = (n: string) => labelScore(p, n)
  switch (challenge.id) {
    case 'close-up':
      return r0(0.5 * L('Near') + 0.5 * s.sharpness)
    case 'playtime':
      return r0(0.4 * L('Action') + 0.35 * s.sharpness + 0.25 * s.exposure)
    case 'cozy':
      return r0(0.35 * (100 - L('Action')) + 0.35 * s.exposure + 0.3 * L('Face'))
    case 'sunny-portrait':
    default:
      return r0(0.3 * L('Eyes') + 0.25 * L('Face') + 0.45 * s.exposure)
  }
}

export const modelEngine: VisionEngine = {
  id: 'pawpularity-mnv3-v2',
  label: 'Trained photo model (MobileNetV3-Small ONNX, Pawpularity)',
  isHeuristic: false,
  evaluate(m, challenge, minQuality) {
    const p = m.photo
    const sharpness = sharpnessScore(m.laplacianVariance)
    const exposure = exposureScore(m)
    const contrast = contrastScore(m)
    const composition = modelComposition(p)
    const resolution = resolutionScore(m)
    const fit = challengeFit(p, challenge, { sharpness, exposure })
    const overall = r0(0.25 * sharpness + 0.2 * exposure + 0.1 * contrast + 0.15 * composition + 0.15 * p.percentile + 0.05 * resolution + 0.1 * fit)
    const notes: string[] = []
    if (sharpness < 35) notes.push('Looks blurry: hold the camera steady or tap to focus.')
    if (m.brightness < 70) notes.push('Too dark: move towards a window or add light.')
    if (m.brightness > 200) notes.push('Too bright: avoid direct flash or backlight.')
    if (contrast < 25) notes.push('Low contrast: a plainer background helps your pet stand out.')
    if (labelProb(p, 'Occlusion') > 0.5) notes.push('Model hint: your pet may be partly hidden. Clear the view.')
    if (labelProb(p, 'Collage') > 0.5 || labelProb(p, 'Info') > 0.5) notes.push('Model hint: this looks like a collage or has text overlays. Use a single plain photo.')
    if (labelProb(p, 'Near') < 0.5) notes.push('Model hint: your pet looks far away. Move closer.')
    if (Math.min(m.width, m.height) < 240) notes.push('Low resolution: upload the original photo instead of a thumbnail.')
    if (notes.length === 0) notes.push('Sharp, well exposed and nicely framed.')
    const clean = m.photo.mode === 'clean'
    return {
      engineId: clean ? 'pawpularity-handcrafted-clean-v2' : this.id,
      engineLabel: clean ? 'Commercial-Clean photo model (105 handcrafted features, starter data only)' : this.label,
      isHeuristic: false,
      scores: { sharpness, exposure, contrast, composition, resolution, challengeFit: fit, overall },
      qualityPass: overall >= minQuality && Math.min(m.width, m.height) >= 200,
      notes,
    }
  },
}

export async function getVisionEngine(): Promise<VisionEngine> {
  return modelEngine
}

export function thumbnail(src: string, size = 96): Promise<string> {
  return loadImage(src).then((img) => {
    const canvas = document.createElement('canvas')
    const scale = size / Math.max(img.naturalWidth, img.naturalHeight)
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.6)
  })
}
