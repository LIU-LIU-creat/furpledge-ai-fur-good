/**
 * Deterministic pixel preprocessing, identical to the Python code in
 * notebooks/furpledge_modeling.ipynb. Integer area averaging avoids the
 * browser-specific filtering of Canvas drawImage scaling.
 */

export interface Raster {
  width: number
  height: number
  /** RGBA bytes */
  data: Uint8ClampedArray | Uint8Array
}

export function readRaster(img: HTMLImageElement): Raster {
  const width = img.naturalWidth
  const height = img.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, width, height).data
  canvas.width = 0
  canvas.height = 0
  return { width, height, data }
}

/** Returns packed RGB (oh*ow*3). */
export function boxResize(src: Raster, oh: number, ow: number): Uint8Array {
  const { width: W, height: H, data } = src
  const out = new Uint8Array(oh * ow * 3)
  const x0 = new Int32Array(ow)
  const x1 = new Int32Array(ow)
  for (let i = 0; i < ow; i++) {
    x0[i] = Math.floor((i * W) / ow)
    x1[i] = Math.max(x0[i] + 1, Math.floor(((i + 1) * W) / ow))
  }
  const acc = new Float64Array(ow * 3)
  for (let oy = 0; oy < oh; oy++) {
    const y0 = Math.floor((oy * H) / oh)
    const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * H) / oh))
    acc.fill(0)
    for (let y = y0; y < y1; y++) {
      const row = y * W * 4
      for (let ox = 0; ox < ow; ox++) {
        let r = 0
        let g = 0
        let b = 0
        for (let x = x0[ox]; x < x1[ox]; x++) {
          const p = row + x * 4
          r += data[p]
          g += data[p + 1]
          b += data[p + 2]
        }
        acc[ox * 3] += r
        acc[ox * 3 + 1] += g
        acc[ox * 3 + 2] += b
      }
    }
    for (let ox = 0; ox < ow; ox++) {
      const n = (y1 - y0) * (x1[ox] - x0[ox])
      for (let k = 0; k < 3; k++) out[(oy * ow + ox) * 3 + k] = Math.floor((2 * acc[ox * 3 + k] + n) / (2 * n))
    }
  }
  return out
}

export function centerCrop(src: Raster, pct: number): Raster {
  const dy = Math.floor((src.height * pct) / 200)
  const dx = Math.floor((src.width * pct) / 200)
  const width = src.width - 2 * dx
  const height = src.height - 2 * dy
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    const s = ((y + dy) * src.width + dx) * 4
    data.set(src.data.subarray(s, s + width * 4), y * width * 4)
  }
  return { width, height, data }
}

function grayInt(rgb: Uint8Array): Float64Array {
  const g = new Float64Array(rgb.length / 3)
  for (let i = 0; i < g.length; i++) g[i] = 299 * rgb[3 * i] + 587 * rgb[3 * i + 1] + 114 * rgb[3 * i + 2]
  return g
}

function toHex(bits: boolean[]): string {
  let hex = ''
  for (let i = 0; i < bits.length; i += 4) {
    let v = 0
    for (let k = 0; k < 4; k++) v = (v << 1) | (bits[i + k] ? 1 : 0)
    hex += v.toString(16)
  }
  return hex
}

export interface HashSet {
  dhash: string
  dhashMirror: string
  bhash: string
  bhashMirror: string
}

export function hashRaster(src: Raster): HashSet {
  const g = grayInt(boxResize(src, 8, 9))
  const d: boolean[] = []
  const dm: boolean[] = []
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      d.push(g[y * 9 + x] > g[y * 9 + x + 1])
      dm.push(g[y * 9 + (8 - x)] > g[y * 9 + (7 - x)])
    }
  }
  const b = grayInt(boxResize(src, 16, 16))
  const med = Float64Array.from(b).sort()[128]
  const bb: boolean[] = []
  const bm: boolean[] = []
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      bb.push(b[y * 16 + x] > med)
      bm.push(b[y * 16 + (15 - x)] > med)
    }
  }
  return { dhash: toHex(d), dhashMirror: toHex(dm), bhash: toHex(bb), bhashMirror: toHex(bm) }
}
