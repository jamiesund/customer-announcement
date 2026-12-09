import { paintBackdrop } from './backdrop'
import { logoOnDark, type PreparedLogo } from './logo'
import { PEN_LINE_HEIGHT, penFont } from './penFonts'
import { drawFreehand } from './penInk'
import { cumulativeLengths, pointAlong, traceAlpha, type Pt } from './penTrace'
import { penIntro } from './penText'
import { drawTldrawToolbar, toolbarBox } from './penToolbar'
import { shadowLayers, tokens, type ThemeColors } from './tokens'
import { LOOP_SECONDS, captionFontOf, introWhenOf, type CaptionFont, type IntroWhen, type Settings } from './types'

/** Seconds before the first action, so the opening matches the blank end of the loop. */
const TYPE_LEAD = 0.16
/** Seconds between the intro appearing and the pen, or between the filled logo and the intro. */
const TYPE_GAP = 0.28
/** Intro fade-in. Ease-in quad, the same curve the Shapes logo uses as it arrives. */
const TEXT_FADE = 0.9
/** How long the finished logo takes to resolve to colour. */
const FILL_SECONDS = 1
/** Shortest pen trace when the intro appears afterwards. Extra time goes to the hold. */
const MIN_DRAW_SECONDS = 2.2
/**
 * The finished frame is held, then eased back to the blank opening.
 * The hold never shrinks for a longer caption. A few blank frames at the
 * end match t = 0, so the loop joins with nothing in motion.
 */
const HOLD_SECONDS = 1.7
const FADE_SECONDS = 0.55
const REST_SECONDS = 0.18

/**
 * Pen style. The toolbar stays on screen with the pen selected. The intro
 * appears in one of tldraw's four fonts. Before shows it first, then the pen
 * draws. After draws the logo first, then the intro appears. The pen traces
 * the logo in black. The trace fills in, and a coloured logo resolves to the
 * uploaded artwork once that fill is done.
 *
 * Both orders end the same way: the finished frame holds, then the ink and
 * the logo fade out to the blank canvas the loop opened on.
 */
export function renderPenFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  phase: number,
  settings: Settings,
  logo: PreparedLogo | null,
  theme: ThemeColors,
) {
  const p = ((phase % 1) + 1) % 1
  const intro = penIntro(settings.captionText)
  const font = captionFontOf(settings.captionFont)
  const when = introWhenOf(settings.introWhen)
  const contours = logo ? logoContours(logo) : []
  ctx.save()
  paintBackdrop(ctx, W, H, theme)

  const scene = layout(ctx, W, H, settings, logo, intro, font)
  const journey = buildJourney(logo, contours, scene, intro, !!logo, when)
  const along = span(p, journey.draw0, journey.draw1)
  const dist = along * journey.total
  const fillT = span(p, journey.draw1, journey.fill1)
  const settled = clamp((p - journey.fill1) / 0.035)
  const shown = intro && p >= journey.type0 ? intro : ''
  const alpha = presence(p, journey.fade0, journey.fade1)
  const textAlpha = shown ? easeInQuad(span(p, journey.type0, journey.type0 + TEXT_FADE / LOOP_SECONDS)) * alpha : 0

  if (textAlpha > 0.001 && scene.textSize > 0) drawTyped(ctx, shown, scene, textAlpha, theme.ink)
  if (alpha > 0 && logo && scene.logoW > 0) {
    drawLogo(ctx, logo, journey.segs, dist, scene, fillT, alpha, theme)
  }

  drawTldrawToolbar(ctx, W, H, 'pen', 0, 'arrow', theme)

  const drawing = p >= journey.draw0 && fillT <= 0 && settled <= 0
  const tip = drawing ? tipAt(journey.segs, dist) : null
  if (tip) drawCrosshair(ctx, tip.x, tip.y, toolbarBox(W, H).scale, theme)
  ctx.restore()
}

interface Scene {
  textX: number
  textY: number
  textW: number
  textH: number
  textSize: number
  font: CaptionFont
  logoX: number
  logoY: number
  logoW: number
  logoH: number
  logoStroke: number
}

interface Journey {
  segs: Seg[]
  total: number
  type0: number
  type1: number
  draw0: number
  draw1: number
  fill1: number
  fade0: number
  fade1: number
}

type Beats = Pick<Journey, 'type0' | 'type1' | 'draw0' | 'draw1' | 'fill1' | 'fade0' | 'fade1'>

function phase(seconds: number): number {
  return seconds / LOOP_SECONDS
}

/** Fade finishes before the last frames, which stay blank so they match t = 0. */
function loopTail(): { fade0: number; fade1: number; contentEnd: number } {
  const fade1 = 1 - phase(REST_SECONDS)
  const fade0 = fade1 - phase(FADE_SECONDS)
  return { fade0, fade1, contentEnd: fade0 - phase(HOLD_SECONDS) }
}

function schedule(text: string, hasLogo: boolean, when: IntroWhen): Beats {
  const tail = loopTail()
  const done = tail.contentEnd
  if (text && hasLogo && when === 'after') {
    const draw0 = phase(TYPE_LEAD)
    const draw1 = draw0 + phase(MIN_DRAW_SECONDS)
    const fill1 = draw1 + phase(FILL_SECONDS)
    const type0 = fill1 + phase(TYPE_GAP)
    return { type0, type1: type0, draw0, draw1, fill1, fade0: tail.fade0, fade1: tail.fade1 }
  }
  if (text && hasLogo) {
    const type0 = phase(TYPE_LEAD)
    const draw0 = type0 + phase(TYPE_GAP)
    const fill1 = done
    const draw1 = Math.min(fill1 - phase(0.4), Math.max(draw0 + phase(0.8), fill1 - phase(FILL_SECONDS)))
    return { type0, type1: type0, draw0, draw1, fill1, fade0: tail.fade0, fade1: tail.fade1 }
  }
  if (hasLogo) {
    const draw0 = 0.03
    const fill1 = done
    return {
      type0: 0,
      type1: 0,
      draw0,
      draw1: fill1 - phase(FILL_SECONDS),
      fill1,
      fade0: tail.fade0,
      fade1: tail.fade1,
    }
  }
  if (text) {
    const type0 = phase(TYPE_LEAD)
    return { type0, type1: type0, draw0: 1, draw1: 1, fill1: 1, fade0: tail.fade0, fade1: tail.fade1 }
  }
  return { type0: 0, type1: 0, draw0: 0.03, draw1: done - phase(FILL_SECONDS), fill1: done, fade0: tail.fade0, fade1: tail.fade1 }
}

function presence(p: number, fade0: number, fade1: number): number {
  if (p <= fade0) return 1
  if (p >= fade1) return 0
  const eased = easeInOutSine((p - fade0) / (fade1 - fade0))
  return eased > 0.999 ? 0 : 1 - eased
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2
}

/** Same arrival curve as the Shapes logo. */
function easeInQuad(t: number): number {
  return t * t
}

function buildJourney(
  logo: PreparedLogo | null,
  contours: Pt[][],
  scene: Scene,
  text: string,
  hasLogo: boolean,
  when: IntroWhen,
): Journey {
  const segs =
    logo && contours.length && logo.width > 0 && scene.logoW > 0
      ? placeStrokes(contours, scene.logoX, scene.logoY, scene.logoW / logo.width, scene.logoH / logo.height, true)
      : []

  let cursor = 0
  for (const seg of segs) {
    seg.start = cursor
    cursor += seg.total
  }

  return { segs, total: cursor, ...schedule(text, hasLogo && segs.length > 0, when) }
}

function drawTyped(ctx: CanvasRenderingContext2D, shown: string, scene: Scene, alpha: number, ink: string) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.font = penFont(scene.font, scene.textSize)
  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(shown, scene.textX, scene.textY + scene.textH / 2)
  ctx.restore()
}

/** 16:9, 16:9 small, 1.91:1, and 4:3. The logo stays centred and a little narrower. */
function isWideFrame(W: number, H: number): boolean {
  const ratio = W / H
  return [16 / 9, 1200 / 628, 4 / 3].some((target) => Math.abs(ratio - target) < 0.02)
}

function layout(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  settings: Settings,
  logo: PreparedLogo | null,
  intro: string,
  font: CaptionFont,
): Scene {
  const minSide = Math.min(W, H)
  const bar = toolbarBox(W, H)
  const top = minSide * 0.05
  const bottom = bar.top - minSide * 0.035
  const availH = Math.max(minSide * 0.24, bottom - top)
  const availW = Math.min(W * 0.86, W - minSide * 0.08)
  const gapGuess = intro && logo ? minSide * 0.04 : 0
  const textRoom = intro ? availH * (logo ? 0.32 : 0.62) : 0
  const logoRoom = logo ? Math.max(minSide * 0.18, availH - textRoom - gapGuess) : 0

  let textSize = 0
  let textW = 0
  let textH = 0
  if (intro) {
    textSize = Math.min(minSide * 0.064, textRoom / PEN_LINE_HEIGHT)
    ctx.font = penFont(font, textSize)
    textW = ctx.measureText(intro).width
    if (textW > availW && textW > 0) {
      textSize *= availW / textW
      ctx.font = penFont(font, textSize)
      textW = ctx.measureText(intro).width
    }
    textH = textSize * PEN_LINE_HEIGHT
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
    textSize,
    font,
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
  dist: number,
  scene: Scene,
  fillT: number,
  alpha: number,
  theme: ThemeColors,
) {
  const hasColor = logo.brandColors.length > 0
  const reveal = clamp(fillT)
  const onDark = logoOnDark(logo, theme)

  ctx.save()
  ctx.fillStyle = theme.ink
  ctx.globalAlpha = (1 - reveal) * alpha
  drawInk(ctx, segs, 0, segs.length, dist, scene.logoStroke)
  ctx.restore()

  if (reveal <= 0) return
  ctx.save()
  ctx.globalAlpha = reveal * alpha
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(onDark === logo.image && !hasColor ? grayscaleOf(logo) : onDark, scene.logoX, scene.logoY, scene.logoW, scene.logoH)
  ctx.restore()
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

/** The draw tool's cross cursor, from the SDK stylesheet. Hotspot is the centre. */
const CROSS_HALO = new Path2D('m25 16h-6.01v-6h-2.98v6h-6.01v3h6.01v6h2.98v-6h6.01z')
const CROSS_INK = new Path2D('m23.9902 17.0103h-6v-6.01h-.98v6.01h-6v.98h6v6.01h.98v-6.01h6z')

function drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, theme: ThemeColors) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.translate(-16, -16)
  ctx.shadowColor = shadowLayers(tokens.shadow[1])[0].color
  ctx.shadowOffsetX = 1
  ctx.shadowOffsetY = 1
  ctx.shadowBlur = 1.2
  ctx.fillStyle = theme.cursorEdge
  ctx.fill(CROSS_HALO)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = theme.cursorInk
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
