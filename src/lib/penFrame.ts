import type { PreparedLogo } from './logo'
import { PEN_INK, drawFreehand } from './penInk'
import { cumulativeLengths, pointAlong, traceAlpha, type Pt } from './penTrace'
import { penIntro, preparePenText, type PenText } from './penText'
import { drawTldrawToolbar, toolbarBox } from './penToolbar'
import type { Settings } from './types'

const CANVAS = '#ffffff'

/**
 * Pen style. The toolbar stays on screen. The pen writes the intro, then traces
 * the logo in black. The trace fills in, and a coloured logo resolves to the
 * uploaded artwork once that fill is done.
 *
 * The pen keeps one speed for the whole path. That speed is the length of the
 * writing, the move onto the logo, and the logo outline, divided by the time
 * before the fill. A longer caption or a larger logo is drawn faster, but the
 * speed does not change mid-stroke.
 *
 * With both text and a logo the path runs from 0.02 to 0.74, then
 *   0.74–0.90 fill, then colour
 *   0.90–1.00 hold, pen tool stays selected
 */
export function renderPenFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  phase: number,
  settings: Settings,
  logo: PreparedLogo | null,
) {
  const p = ((phase % 1) + 1) % 1
  const intro = penIntro(settings.captionText)
  const text = intro ? preparePenText(intro) : null
  const contours = logo ? logoContours(logo) : []
  ctx.save()
  ctx.fillStyle = CANVAS
  ctx.fillRect(0, 0, W, H)

  const scene = layout(W, H, settings, logo, text)
  const journey = buildJourney(text, logo, contours, scene, !!intro, !!logo)
  const along = span(p, journey.draw0, journey.draw1)
  const dist = along * journey.total
  const fillT = span(p, journey.draw1, journey.fill1)
  const settled = clamp((p - journey.fill1) / 0.035)

  if (journey.logoFrom > 0) {
    ctx.save()
    ctx.fillStyle = PEN_INK
    drawInk(ctx, journey.segs, 0, journey.logoFrom, dist, scene.textStroke)
    ctx.restore()
  }
  if (logo && scene.logoW > 0) {
    drawLogo(ctx, logo, journey.segs, journey.logoFrom, dist, scene, fillT)
  }

  drawTldrawToolbar(ctx, W, H, 'pen', 0)

  const tip = fillT <= 0 ? tipAt(journey.segs, dist) : null
  if (tip && settled <= 0) {
    drawCrosshair(ctx, tip.x, tip.y, toolbarBox(W, H).scale)
  }
  ctx.restore()
}

interface Scene {
  textX: number
  textY: number
  textW: number
  textH: number
  textStroke: number
  logoX: number
  logoY: number
  logoW: number
  logoH: number
  logoStroke: number
}

interface Journey {
  segs: Seg[]
  /** First segment that belongs to the logo. Text, and the move onto the logo, come before it. */
  logoFrom: number
  total: number
  draw0: number
  draw1: number
  fill1: number
}

function schedule(hasText: boolean, hasLogo: boolean): Pick<Journey, 'draw0' | 'draw1' | 'fill1'> {
  if (hasText && hasLogo) return { draw0: 0.02, draw1: 0.74, fill1: 0.9 }
  if (hasLogo) return { draw0: 0.03, draw1: 0.7, fill1: 0.88 }
  return { draw0: 0.03, draw1: 0.5, fill1: 0.62 }
}

function buildJourney(
  text: PenText | null,
  logo: PreparedLogo | null,
  contours: Pt[][],
  scene: Scene,
  hasText: boolean,
  hasLogo: boolean,
): Journey {
  const textSegs =
    text && text.strokes.length && text.width > 0
      ? placeStrokes(text.strokes, scene.textX, scene.textY, scene.textW / text.width, scene.textH / text.height, true)
      : []
  const logoSegs =
    logo && contours.length && logo.width > 0 && scene.logoW > 0
      ? placeStrokes(contours, scene.logoX, scene.logoY, scene.logoW / logo.width, scene.logoH / logo.height, true)
      : []

  const segs = [...textSegs]
  const from = endOf(textSegs)
  const to = startOf(logoSegs)
  if (from && to && Math.hypot(to.x - from.x, to.y - from.y) > 2) {
    const hop = [from, to]
    const cum = cumulativeLengths(hop)
    const total = cum[cum.length - 1] ?? 0
    if (total > 0) segs.push({ pts: hop, cum, total, draw: false, start: 0 })
  }
  const logoFrom = segs.length
  segs.push(...logoSegs)

  let cursor = 0
  for (const seg of segs) {
    seg.start = cursor
    cursor += seg.total
  }

  return { segs, logoFrom, total: cursor, ...schedule(hasText, hasLogo) }
}

/** 16:9, 16:9 small, 1.91:1, and 4:3. The logo stays centred and a little narrower. */
function isWideFrame(W: number, H: number): boolean {
  const ratio = W / H
  return [16 / 9, 1200 / 628, 4 / 3].some((target) => Math.abs(ratio - target) < 0.02)
}

function layout(
  W: number,
  H: number,
  settings: Settings,
  logo: PreparedLogo | null,
  text: PenText | null,
): Scene {
  const minSide = Math.min(W, H)
  const bar = toolbarBox(W, H)
  const top = minSide * 0.05
  const bottom = bar.top - minSide * 0.035
  const availH = Math.max(minSide * 0.24, bottom - top)
  const availW = Math.min(W * 0.86, W - minSide * 0.08)
  const gapGuess = text && logo ? minSide * 0.04 : 0
  const textRoom = text ? availH * (logo ? 0.32 : 0.62) : 0
  const logoRoom = logo ? Math.max(minSide * 0.18, availH - textRoom - gapGuess) : 0

  let textW = 0
  let textH = 0
  if (text && text.width > 0 && text.height > 0) {
    const scale = Math.min(availW / text.width, textRoom / text.height)
    textW = text.width * scale
    textH = text.height * scale
  }

  const wide = isWideFrame(W, H)
  let logoW = 0
  let logoH = 0
  if (logo && logo.width > 0 && logo.height > 0) {
    const k = Math.min(availW / logo.width, logoRoom / logo.height) * Math.min(1, settings.logoScale / 0.4)
    logoW = logo.width * k
    logoH = logo.height * k
    if (wide) {
      logoW *= 0.8
      logoH *= 0.8
    }
  }

  const gap = textH && logoH ? minSide * 0.04 : 0
  const groupH = textH + gap + logoH
  const groupTop = top + Math.max(0, (availH - groupH) / 2)
  // Wide frames keep the logo in the middle of the canvas, with or without intro text.
  // Other frames do the same when there is no intro. The anchor is the ink's
  // centre of mass, so a mark with a small shape hanging under it does not sit high.
  const logoAnchor = logo?.centerY ?? 0.5
  const logoY = wide || !textH ? H / 2 - logoH * logoAnchor : groupTop + textH + gap
  const textY = wide && textH && logoH ? Math.max(top, logoY - gap - textH) : groupTop

  return {
    textX: (W - textW) / 2,
    textY,
    textW,
    textH,
    textStroke: Math.max(2, textH * 0.034),
    logoX: (W - logoW) / 2,
    logoY,
    logoW,
    logoH,
    logoStroke: Math.max(2.2, Math.min(logoW, logoH) * 0.02),
  }
}

function drawLogo(
  ctx: CanvasRenderingContext2D,
  logo: PreparedLogo,
  segs: Seg[],
  logoFrom: number,
  dist: number,
  scene: Scene,
  fillT: number,
) {
  const hasColor = logo.brandColors.length > 0
  const grayT = hasColor ? clamp(fillT / 0.42) : fillT
  const colorT = hasColor ? clamp((fillT - 0.5) / 0.5) : 0

  ctx.save()
  ctx.fillStyle = PEN_INK
  ctx.globalAlpha = 1 - grayT
  drawInk(ctx, segs, logoFrom, segs.length, dist, scene.logoStroke)
  ctx.restore()

  if (grayT > 0) {
    ctx.save()
    ctx.globalAlpha = grayT * (1 - colorT)
    ctx.drawImage(grayscaleOf(logo), scene.logoX, scene.logoY, scene.logoW, scene.logoH)
    ctx.restore()
  }
  if (colorT > 0) {
    ctx.save()
    ctx.globalAlpha = colorT
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo.image, scene.logoX, scene.logoY, scene.logoW, scene.logoH)
    ctx.restore()
  }
}

interface Seg {
  pts: Pt[]
  cum: number[]
  total: number
  /** Distance from the start of the journey to the start of this segment. */
  start: number
  /** Pen-up moves between strokes take the same time per pixel, but leave no ink. */
  draw: boolean
}

function placeStrokes(strokes: Pt[][], x: number, y: number, sx: number, sy: number, lift: boolean): Seg[] {
  const segs: Seg[] = []
  let prev: Pt | null = null
  for (const stroke of strokes) {
    if (stroke.length < 2) continue
    const pts = stroke.map((p) => ({ x: x + p.x * sx, y: y + p.y * sy }))
    const start = pts[0]
    if (lift && prev && Math.hypot(start.x - prev.x, start.y - prev.y) > 2) {
      const hop = [prev, start]
      const cum = cumulativeLengths(hop)
      const total = cum[cum.length - 1] ?? 0
      if (total > 0) segs.push({ pts: hop, cum, total, draw: false, start: 0 })
    }
    const cum = cumulativeLengths(pts)
    const total = cum[cum.length - 1] ?? 0
    if (total < 0.5) continue
    segs.push({ pts, cum, total, draw: true, start: 0 })
    prev = pts[pts.length - 1]
  }
  return segs
}

function drawInk(ctx: CanvasRenderingContext2D, segs: Seg[], from: number, to: number, dist: number, size: number) {
  for (let i = from; i < to; i++) {
    const seg = segs[i]
    if (!seg.draw) continue
    const end = seg.start + seg.total
    if (dist >= end - 0.01) {
      drawFreehand(ctx, seg.pts, size, true)
      continue
    }
    if (dist <= seg.start) return
    drawFreehand(ctx, prefix(seg, dist - seg.start), size, false)
    return
  }
}

function tipAt(segs: Seg[], dist: number): Pt | null {
  if (!segs.length) return null
  const last = segs[segs.length - 1]
  const capped = Math.max(0, Math.min(dist, last.start + last.total))
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]
    const end = seg.start + seg.total
    if (capped <= end || i === segs.length - 1) {
      return pointAlong(seg.pts, seg.cum, Math.max(0, Math.min(seg.total, capped - seg.start)))
    }
  }
  return null
}

function prefix(seg: Seg, dist: number): Pt[] {
  const out: Pt[] = [seg.pts[0]]
  for (let i = 1; i < seg.pts.length; i++) {
    if ((seg.cum[i] ?? 0) <= dist) {
      out.push(seg.pts[i])
      continue
    }
    const prev = seg.cum[i - 1] ?? 0
    const span = (seg.cum[i] ?? prev) - prev
    const t = span === 0 ? 1 : (dist - prev) / span
    const a = seg.pts[i - 1]
    const b = seg.pts[i]
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    break
  }
  if (out.length < 2) out.push(seg.pts[Math.min(1, seg.pts.length - 1)])
  return out
}

function startOf(segs: Seg[]): Pt | null {
  return segs[0]?.pts[0] ?? null
}

function endOf(segs: Seg[]): Pt | null {
  const last = segs[segs.length - 1]
  if (!last || !last.pts.length) return null
  return last.pts[last.pts.length - 1]
}

/** The draw tool's cross cursor, from the SDK stylesheet. Hotspot is the centre. */
const CROSS_HALO = new Path2D('m25 16h-6.01v-6h-2.98v6h-6.01v3h6.01v6h2.98v-6h6.01z')
const CROSS_INK = new Path2D('m23.9902 17.0103h-6v-6.01h-.98v6.01h-6v.98h6v6.01h.98v-6.01h6z')

function drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.translate(-16, -16)
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
  ctx.shadowOffsetX = 1
  ctx.shadowOffsetY = 1
  ctx.shadowBlur = 1.2
  ctx.fillStyle = '#ffffff'
  ctx.fill(CROSS_HALO)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = '#231f1f'
  ctx.fill(CROSS_INK)
  ctx.restore()
}

const traces = new WeakMap<HTMLCanvasElement, Pt[][]>()
const grays = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

function logoContours(logo: PreparedLogo): Pt[][] {
  const hit = traces.get(logo.image)
  if (hit) return hit
  const min = Math.min(logo.width, logo.height) * 0.045
  const next = traceAlpha(logo.image, 260, min)
  traces.set(logo.image, next)
  return next
}

function grayscaleOf(logo: PreparedLogo): HTMLCanvasElement {
  const hit = grays.get(logo.image)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = logo.width
  canvas.height = logo.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return logo.image
  ctx.drawImage(logo.image, 0, 0)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue
    const y = d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722
    d[i] = y
    d[i + 1] = y
    d[i + 2] = y
  }
  ctx.putImageData(img, 0, 0)
  grays.set(logo.image, canvas)
  return canvas
}

function span(phase: number, a: number, b: number): number {
  if (b <= a) return phase >= b ? 1 : 0
  return clamp((phase - a) / (b - a))
}

function clamp(v: number): number {
  return Math.max(0, Math.min(1, v))
}
