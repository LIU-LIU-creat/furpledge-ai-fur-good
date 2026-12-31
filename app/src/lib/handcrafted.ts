import { boxResize, type Raster } from './pixels'

/**
 * Browser-reproducible handcrafted photo features (105 values), a line-by-line port of
 * `image_features()` in notebooks/furpledge_modeling.ipynb (Cell 14).
 * Input: the full-resolution RGBA raster from Canvas getImageData.
 * All arithmetic is float64 (JS numbers), matching NumPy float64.
 */

export const CANON = 128

type Plane = Float64Array

function mean(a: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return s / a.length
}

function std(a: ArrayLike<number>): number {
  const m = mean(a)
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m)
  return Math.sqrt(s / a.length)
}

function median(a: ArrayLike<number>): number {
  const s = Float64Array.from(a as ArrayLike<number>).sort()
  const n = s.length
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
}

function lap(g: Plane, h: number, w: number): { L: Plane; h: number; w: number } {
  const oh = h - 2
  const ow = w - 2
  const L = new Float64Array(oh * ow)
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const cy = y + 1
      const cx = x + 1
      L[y * ow + x] = g[cy * w + (cx - 1)] + g[cy * w + (cx + 1)] + g[(cy - 1) * w + cx] + g[(cy + 1) * w + cx] - 4 * g[cy * w + cx]
    }
  }
  return { L, h: oh, w: ow }
}

function half(g: Plane, h: number, w: number): { g: Plane; h: number; w: number } {
  const oh = Math.floor(h / 2)
  const ow = Math.floor(w / 2)
  const o = new Float64Array(oh * ow)
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      o[y * ow + x] = (g[2 * y * w + 2 * x] + g[2 * y * w + 2 * x + 1] + g[(2 * y + 1) * w + 2 * x] + g[(2 * y + 1) * w + 2 * x + 1]) / 4
    }
  }
  return { g: o, h: oh, w: ow }
}

export interface HandcraftedFeatures {
  names: string[]
  values: number[]
}

export function handcraftedFeatures(src: Raster): HandcraftedFeatures {
  const H = src.height
  const W = src.width
  const N = CANON
  const packed = boxResize(src, N, N)
  const n = N * N
  const R = new Float64Array(n)
  const G = new Float64Array(n)
  const B = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    R[i] = packed[3 * i]
    G[i] = packed[3 * i + 1]
    B[i] = packed[3 * i + 2]
  }
  const Y = new Float64Array(n)
  const S = new Float64Array(n)
  const mxA = new Float64Array(n)
  const mnA = new Float64Array(n)
  const dA = new Float64Array(n)
  const hue = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const r = R[i]
    const g = G[i]
    const b = B[i]
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b
    const mx = Math.max(r, g, b)
    const mn = Math.min(r, g, b)
    const d = mx - mn
    mxA[i] = mx
    mnA[i] = mn
    dA[i] = d
    S[i] = mx > 0 ? d / Math.max(mx, 1) : 0.0
    const dd = Math.max(d, 1)
    let h = mx === r ? (((g - b) / dd) % 6 + 6) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4
    if (!(d > 0)) h = 0.0
    hue[i] = h
  }
  const V = mxA.map((v) => v / 255.0)

  const names: string[] = []
  const vals: number[] = []
  const f = (k: string, v: number) => {
    names.push(k)
    vals.push(v)
  }
  const frac = (pred: (i: number) => boolean, idx?: number[]) => {
    let c = 0
    if (idx) {
      for (const i of idx) if (pred(i)) c++
      return c / idx.length
    }
    for (let i = 0; i < n; i++) if (pred(i)) c++
    return c / n
  }

  f('aspect', W / H)
  f('log_pixels', Math.log(W * H))
  for (const [nm, ch] of [['r', R], ['g', G], ['b', B]] as [string, Plane][]) {
    f(nm + '_mean', mean(ch))
    f(nm + '_std', std(ch))
  }
  f('y_mean', mean(Y))
  f('y_std', std(Y))
  f('sat_mean', mean(S))
  f('sat_std', std(S))
  f('val_mean', mean(V))
  const rg = new Float64Array(n)
  const yb = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    rg[i] = R[i] - G[i]
    yb[i] = 0.5 * (R[i] + G[i]) - B[i]
  }
  f('colorfulness', Math.sqrt(std(rg) ** 2 + std(yb) ** 2) + 0.3 * Math.sqrt(mean(rg) ** 2 + mean(yb) ** 2))
  f('dark_frac', frac((i) => Y[i] < 20))
  f('bright_frac', frac((i) => Y[i] > 235))
  f('gray_frac', frac((i) => S[i] < 0.1))
  const skin = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    skin[i] = R[i] > 95 && G[i] > 40 && B[i] > 20 && dA[i] > 15 && Math.abs(R[i] - G[i]) > 15 && R[i] > G[i] && R[i] > B[i] ? 1 : 0
  }
  f('skin_frac', frac((i) => skin[i] === 1))
  f('green_frac', frac((i) => G[i] > R[i] + 10 && G[i] > B[i] + 10))
  f('blue_frac', frac((i) => B[i] > R[i] + 10 && B[i] > G[i]))

  for (let k = 0; k < 8; k++) f(`yhist${k}`, frac((i) => Y[i] >= k * 32 && Y[i] < (k + 1) * 32 + (k === 7 ? 1 : 0)))
  for (let k = 0; k < 4; k++) f(`shist${k}`, frac((i) => S[i] >= k * 0.25 && S[i] < (k + 1) * 0.25 + (k === 3 ? 1 : 0)))
  for (let k = 0; k < 6; k++) f(`hhist${k}`, frac((i) => S[i] > 0.2 && hue[i] >= k && hue[i] < k + 1))

  // multi-scale Laplacian pyramid
  let g: Plane = Y
  let gh = N
  let gw = N
  for (let lvl = 0; lvl < 3; lvl++) {
    const { L } = lap(g, gh, gw)
    f(`lap_logvar${lvl}`, Math.log1p(std(L) ** 2))
    let a = 0
    for (let i = 0; i < L.length; i++) a += Math.abs(L[i])
    f(`lap_abs${lvl}`, a / L.length)
    const h2 = half(g, gh, gw)
    g = h2.g
    gh = h2.h
    gw = h2.w
  }

  const magAt = new Float64Array(n) // mag on interior, 0 on border (like E)
  let gxAbs = 0
  let gyAbs = 0
  let magSum = 0
  let cnt = 0
  let dens = 0
  let strong = 0
  let flat = 0
  const iw = N - 2
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1; x < N - 1; x++) {
      const gx = Y[y * N + x + 1] - Y[y * N + x - 1]
      const gy = Y[(y + 1) * N + x] - Y[(y - 1) * N + x]
      const mag = Math.sqrt(gx * gx + gy * gy)
      magAt[y * N + x] = mag
      magSum += mag
      gxAbs += Math.abs(gx)
      gyAbs += Math.abs(gy)
      if (mag > 40) dens++
      if (mag > 100) strong++
      if (mag < 2) flat++
      cnt++
    }
  }
  void iw
  f('edge_mean', magSum / cnt)
  f('edge_density', dens / cnt)
  f('edge_strong', strong / cnt)
  f('edge_hv_ratio', gxAbs / cnt / (gyAbs / cnt + 1e-6))

  const E = magAt
  let tot = 0
  for (let i = 0; i < n; i++) tot += E[i]
  tot += 1e-6
  let cen = 0
  for (let y = 32; y < 96; y++) for (let x = 32; x < 96; x++) cen += E[y * N + x]
  f('center_energy', cen / tot)
  let cy = 0
  let cx = 0
  for (let y = 0; y < N; y++) {
    let rs = 0
    for (let x = 0; x < N; x++) rs += E[y * N + x]
    cy += rs * (y / (N - 1))
  }
  cy /= tot
  for (let x = 0; x < N; x++) {
    let cs = 0
    for (let y = 0; y < N; y++) cs += E[y * N + x]
    cx += cs * (x / (N - 1))
  }
  cx /= tot
  f('centroid_x', cx)
  f('centroid_y', cy)
  f('centroid_off', Math.sqrt((cx - 0.5) ** 2 + (cy - 0.5) ** 2))

  const border: number[] = []
  const inner: number[] = []
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x
      if (!(y >= 16 && y < 112 && x >= 16 && x < 112)) border.push(i)
      if (y >= 32 && y < 96 && x >= 32 && x < 96) inner.push(i)
    }
  }
  const pick = (a: Plane, idx: number[]) => Float64Array.from(idx, (i) => a[i])
  const centerY = mean(pick(Y, inner))
  const borderY = mean(pick(Y, border))
  f('center_y', centerY)
  f('border_y', borderY)
  f('center_border_y', centerY - borderY)
  f('center_ystd', std(pick(Y, inner)))
  f('border_ystd', std(pick(Y, border)))
  f('center_sat', mean(pick(S, inner)))
  f('border_sat', mean(pick(S, border)))
  f('border_edge', mean(pick(E, border)))
  f('center_edge', mean(pick(E, inner)))
  let br = 0
  let bg = 0
  let bb = 0
  for (const i of border) {
    br += R[i]
    bg += G[i]
    bb += B[i]
  }
  br /= border.length
  bg /= border.length
  bb /= border.length
  const dist = new Float64Array(n)
  for (let i = 0; i < n; i++) dist[i] = Math.sqrt((R[i] - br) ** 2 + (G[i] - bg) ** 2 + (B[i] - bb) ** 2)
  f('fg_frac', frac((i) => dist[i] > 60))
  f('fg_center', frac((i) => dist[i] > 60, inner))
  f('border_uniform', frac((i) => dist[i] < 25, border))
  f('skin_center', frac((i) => skin[i] === 1, inner))
  f('skin_border', frac((i) => skin[i] === 1, border))

  let sh = 0
  let sv = 0
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      sh += Math.abs(Y[y * N + x] - Y[y * N + (N - 1 - x)])
      sv += Math.abs(Y[y * N + x] - Y[(N - 1 - y) * N + x])
    }
  }
  f('sym_h', sh / n)
  f('sym_v', sv / n)

  // collage / text-overlay cues: long straight seams
  let seamRow = -Infinity
  for (let y = 0; y < N - 1; y++) {
    let c = 0
    for (let x = 0; x < N; x++) if (Math.abs(Y[(y + 1) * N + x] - Y[y * N + x]) > 30) c++
    seamRow = Math.max(seamRow, c / N)
  }
  let seamCol = -Infinity
  for (let x = 0; x < N - 1; x++) {
    let c = 0
    for (let y = 0; y < N; y++) if (Math.abs(Y[y * N + x + 1] - Y[y * N + x]) > 30) c++
    seamCol = Math.max(seamCol, c / N)
  }
  f('seam_row', seamRow)
  f('seam_col', seamCol)
  f('flat_frac', flat / cnt)
  f('white_frac', frac((i) => mnA[i] > 240))
  f('black_frac', frac((i) => mxA[i] < 15))
  const band = (y0: number, y1: number) => {
    let s = 0
    let c = 0
    for (let y = y0; y < y1; y++) for (let x = 0; x < N; x++) {
      s += E[y * N + x]
      c++
    }
    return s / c
  }
  f('top_edge', band(1, 24))
  f('bottom_edge', band(104, 127))

  // coarse spatial layout
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const a0 = Math.floor((i * N) / 3)
      const a1 = Math.floor(((i + 1) * N) / 3)
      const b0 = Math.floor((j * N) / 3)
      const b1 = Math.floor(((j + 1) * N) / 3)
      const idx: number[] = []
      for (let y = a0; y < a1; y++) for (let x = b0; x < b1; x++) idx.push(y * N + x)
      f(`gy${i}${j}`, mean(pick(Y, idx)))
      f(`gs${i}${j}`, mean(pick(S, idx)))
      f(`ge${i}${j}`, mean(pick(E, idx)))
    }
  }

  // local contrast / sharpness spread over 8x8 blocks
  const blk = new Float64Array(64)
  for (let by = 0; by < 8; by++) {
    for (let bx = 0; bx < 8; bx++) {
      let s = 0
      for (let y = by * 16; y < by * 16 + 16; y++) for (let x = bx * 16; x < bx * 16 + 16; x++) s += E[y * N + x]
      blk[by * 8 + bx] = s / 256
    }
  }
  let bmax = -Infinity
  for (const v of blk) bmax = Math.max(bmax, v)
  f('blk_edge_std', std(blk))
  f('blk_edge_max', bmax)
  f('blk_edge_ratio', bmax / (median(blk) + 1e-6))

  return { names, values: vals }
}
