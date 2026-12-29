import type { CheckLog } from '../types'

export interface CardData {
  log: CheckLog
  photo: string | null
  streak: number
  points: number
  shares: { petName: string; itemLabel: string; amount: number }[]
  brand: string
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image'))
    img.src = src
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Render a shareable check-in card (1080x1350) locally on a canvas. */
export async function renderShareCard(data: CardData): Promise<string> {
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0f766e')
  bg.addColorStop(1, '#134e4a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#fef3c7'
  ctx.font = 'bold 64px system-ui, sans-serif'
  ctx.fillText('FurPledge', 72, 120)
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = '34px system-ui, sans-serif'
  ctx.fillText('Daily check-in · ' + data.log.challengeTitle, 72, 172)

  // photo
  const px = 72
  const py = 220
  const pw = W - 144
  const ph = 640
  ctx.save()
  roundRect(ctx, px, py, pw, ph, 36)
  ctx.clip()
  ctx.fillStyle = '#f5f5f4'
  ctx.fillRect(px, py, pw, ph)
  if (data.photo) {
    try {
      const img = await loadImg(data.photo)
      const s = Math.max(pw / img.naturalWidth, ph / img.naturalHeight)
      const dw = img.naturalWidth * s
      const dh = img.naturalHeight * s
      ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh)
    } catch {
      /* leave blank */
    }
  }
  ctx.restore()

  ctx.fillStyle = '#ffffff'
  roundRect(ctx, 72, 900, W - 144, 330, 36)
  ctx.fill()

  ctx.fillStyle = '#0f766e'
  ctx.font = 'bold 52px system-ui, sans-serif'
  ctx.fillText(`RM ${data.log.amount.toFixed(2)} unlocked for rescues`, 112, 975)
  ctx.fillStyle = '#334155'
  ctx.font = '34px system-ui, sans-serif'
  ctx.fillText(`Streak: ${data.streak} day${data.streak === 1 ? "" : "s"}   ·   Guardian points: ${data.points}   ·   Quality ${data.log.scores.overall}/100`, 112, 1030)

  const top = [...data.shares].sort((a, b) => b.amount - a.amount)
  const grouped = new Map<string, number>()
  for (const s of top) grouped.set(s.petName, (grouped.get(s.petName) ?? 0) + s.amount)
  const line = [...grouped.entries()]
    .slice(0, 2)
    .map(([n, a]) => `${n} RM ${a.toFixed(2)}`)
    .join('   ·   ')
  ctx.fillStyle = '#475569'
  ctx.font = '30px system-ui, sans-serif'
  ctx.fillText('Top allocations by care burden: ' + (line || '—'), 112, 1095)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '26px system-ui, sans-serif'
  ctx.fillText('Sponsored by ' + data.brand, 112, 1150)
  ctx.fillText('Synthetic Demo Data · Simulated Transactions', 112, 1190)

  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  ctx.font = '28px system-ui, sans-serif'
  ctx.fillText('Competition prototype · not an official PetFinder.my service', 72, 1300)
  return c.toDataURL('image/png')
}

export function shareText(data: CardData): string {
  return `I just completed today's FurPledge challenge "${data.log.challengeTitle}" 🐾 My check-in unlocked RM ${data.log.amount.toFixed(2)} of brand sponsorship for overlooked rescue pets. ${data.streak}-day streak! #FurPledgeDemo`
}
