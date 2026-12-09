import badgeUrl from '../assets/made-with-tldraw.png'
import { paintBackdrop } from './backdrop'
import { logoOnDark, whiteInk, type PreparedLogo } from './logo'
import { drawTldrawToolbar, toolbarBox } from './penToolbar'
import { themes, type ThemeColors } from './tokens'
import { arrowCountOf, shapeColorOf, shapeOf, LOOP_SECONDS, type Settings, type ShapeKind } from './types'

/** Official mark, 1024×341. */
const BADGE_ASPECT = 1024 / 341

let badgeImage: HTMLImageElement | null = null
let badgeWhite: HTMLCanvasElement | null = null
let badgeReady: Promise<void> | null = null

/** Resolves once the Made with tldraw mark can be drawn. */
export function whenBadgeReady(): Promise<void> {
  if (badgeImage) return Promise.resolve()
  if (!badgeReady) {
    badgeReady = new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => {
        badgeImage = img
        badgeWhite = whiteInk(img, img.naturalWidth || img.width, img.naturalHeight || img.height)
        resolve()
      }
      img.onerror = () => reject(new Error('The Made with tldraw mark could not be loaded.'))
      img.src = badgeUrl
    })
  }
  return badgeReady
}

void whenBadgeReady()

/**
 * Arrows style. The toolbar stays on screen with the arrow tool selected.
 * Block arrows fly in from outside the frame, point at the logo, fidget once
 * they have landed, then fly back out so the loop can start again.
 *
 *   0.00–0.31  arrive, staggered around the logo
 *   0.31–0.80  hold and wiggle
 *   0.80–0.97  leave along the same paths
 *   0.97–1.00  a short empty beat, so the next entrance follows straight on
 *
 * `seed` picks one balanced arrangement. It stays fixed for a loop, and a new
 * seed is chosen while the arrows are off screen.
 */
export function rollArrowSeed(): number {
  return (Math.random() * 0x7fffffff) | 0 || 1
}

export function renderArrowFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  phase: number,
  settings: Settings,
  logo: PreparedLogo | null,
  theme: ThemeColors,
  seed = 1,
) {
  const p = ((phase % 1) + 1) % 1
  ctx.save()
  paintBackdrop(ctx, W, H, theme)

  const shape = shapeOf(settings.shape)
  const color = shapeColorOf(shape, settings.shapeColors).hex
  const scene = layout(W, H, settings, logo)
  const arrows = arrowsFor(W, H, scene, seed, arrowCountOf(settings.arrowCount), shape)
  const seconds = p * LOOP_SECONDS

  const drawn = arrows
    .map((arrow) => ({ arrow, progress: flyProgress(p, arrow.delay) }))
    .sort((a, b) => b.arrow.tipR - a.arrow.tipR)

  for (const { arrow, progress } of drawn) {
    drawArrow(ctx, arrow, progress, seconds, shape, color)
  }

  if (logo && scene.logoW > 0) {
    const opacity = logoOpacity(p, arrows)
    if (opacity > 0.001) {
      ctx.save()
      ctx.globalAlpha = opacity
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(logoOnDark(logo, theme), scene.logoX, scene.logoY, scene.logoW, scene.logoH)
      ctx.restore()
    }
  }
  const badge = badgeOpacity(p, arrows)
  if (badge > 0.001) {
    ctx.save()
    ctx.globalAlpha = badge
    drawBadge(ctx, scene.badgeX, scene.badgeY, scene.badge, theme)
    ctx.restore()
  }

  drawTldrawToolbar(ctx, W, H, shape, 0, 'arrow', theme)
  ctx.restore()
}

interface Scene {
  focusX: number
  focusY: number
  logoX: number
  logoY: number
  logoW: number
  logoH: number
  badgeX: number
  badgeY: number
  badge: BadgeMetrics
  /** Logo and mark bounds. Arrow bodies stay outside this rectangle. */
  left: number
  top: number
  right: number
  bottom: number
}

interface BadgeMetrics {
  w: number
  h: number
}

function layout(W: number, H: number, settings: Settings, logo: PreparedLogo | null): Scene {
  const minSide = Math.min(W, H)
  const bar = toolbarBox(W, H)
  const top = minSide * 0.055
  const bottom = bar.top - minSide * 0.04
  const availH = Math.max(minSide * 0.2, bottom - top)
  const availW = Math.min(W * 0.86, W - minSide * 0.08)

  let badge = measureBadge(minSide * 0.078)
  if (badge.w > availW) {
    badge = measureBadge(badge.h * (availW / badge.w))
  }

  const gap = logo ? minSide * 0.042 : 0
  const logoRoomW = Math.min(availW, W * (W / H > 1.35 ? 0.48 : 0.56))
  const logoRoomH = Math.max(minSide * 0.16, availH - badge.h - gap)

  let logoW = 0
  let logoH = 0
  if (logo && logo.width > 0 && logo.height > 0) {
    const k = Math.min(logoRoomW / logo.width, logoRoomH / logo.height) * Math.min(1.05, settings.logoScale / 0.4)
    logoW = logo.width * k
    logoH = logo.height * k
  }

  const groupH = badge.h + gap + logoH
  const groupTop = top + Math.max(0, (availH - groupH) / 2)
  const badgeX = (W - badge.w) / 2
  const badgeY = groupTop
  const logoX = (W - logoW) / 2
  // Shift by the ink's centre of mass so a mark with a shape underneath
  // still sits in the middle of the gap under the badge.
  const inkShift = logo && logoH > 0 ? logoH * (logo.centerY - 0.5) : 0
  const logoY = Math.max(badgeY + badge.h + gap * 0.45, badgeY + badge.h + gap - inkShift)

  const pad = minSide * 0.028
  const left = Math.min(badgeX, logoW > 0 ? logoX : badgeX) - pad
  const right = Math.max(badgeX + badge.w, logoW > 0 ? logoX + logoW : badgeX + badge.w) + pad
  const lockTop = badgeY - pad
  const lockBottom = (logoH > 0 ? logoY + logoH : badgeY + badge.h) + pad

  return {
    focusX: (left + right) / 2,
    focusY: (lockTop + lockBottom) / 2,
    logoX,
    logoY,
    logoW,
    logoH,
    badgeX,
    badgeY,
    badge,
    left,
    top: lockTop,
    right,
    bottom: lockBottom,
  }
}

interface ArrowSpec {
  /** Radians. 0 points right, positive points down. */
  angle: number
  /** 0 sits on the lockup, 1 sits out by the frame. */
  reach: number
  /** Length as a fraction of the short side. */
  size: number
  /** Extra rotation, so the arrow aims near the logo rather than dead at its centre. */
  aim: number
}

interface Arrow {
  tipX: number
  tipY: number
  angle: number
  aim: number
  length: number
  tipR: number
  /** How far the tip travels to clear the frame. */
  travel: number
  delay: number
  id: number
}

/** Shortest arrow, as a fraction of the frame's short side. Nothing is drawn smaller. */
const MIN_ARROW = 0.15

/**
 * Large, small, medium, repeating, so neighbours differ and each size is
 * spread evenly around the logo. The gaps between tiers stay wide; fitting
 * scales the whole set together instead of squashing the big ones down.
 */
const SIZE_ORDER = ['large', 'small', 'medium'] as const

function arrowSize(kind: (typeof SIZE_ORDER)[number], t: number): number {
  if (kind === 'small') return MIN_ARROW + t * 0.02
  if (kind === 'medium') return 0.27 + t * 0.03
  return 0.42 + t * 0.04
}

/**
 * Near, mid, and far, per size. The near slot is not the same radius for
 * every size: a large arrow needs more room, so its near position sits a
 * little further out than a small one, but still inside the outer ring.
 */
const REACH: Record<(typeof SIZE_ORDER)[number], [number, number, number]> = {
  small: [0.3, 0.58, 0.86],
  medium: [0.38, 0.66, 0.94],
  large: [0.5, 0.76, 1],
}

function buildSpecs(seed: number, count: number): ArrowSpec[] {
  const ring = mulberry32(seed)
  const spin = ring() * 360
  const shift = Math.floor(ring() * SIZE_ORDER.length)
  const specs: ArrowSpec[] = []
  for (let i = 0; i < count; i++) {
    const r = mulberry32((seed + 1) * 1000 + i * 97)
    const step = 360 / count
    const kindIndex = (i + shift) % SIZE_ORDER.length
    const kind = SIZE_ORDER[kindIndex]
    // Rotate which size takes the near slot, so the arrows closest to the
    // logo are a mix and two near arrows are never neighbours.
    const slot = (kindIndex + Math.floor(i / SIZE_ORDER.length)) % REACH[kind].length
    specs.push({
      angle: deg(spin + i * step + (r() - 0.5) * step * 0.22),
      reach: REACH[kind][slot],
      size: Math.max(MIN_ARROW, arrowSize(kind, r())),
      aim: deg((r() - 0.5) * (kind === 'large' ? 8 : 12)),
    })
  }
  return specs
}

function delaysFor(specs: ArrowSpec[], rand: () => number): number[] {
  const start = rand() * Math.PI * 2
  const order = specs
    .map((spec, index) => ({ index, turn: wrap(spec.angle - start) }))
    .sort((a, b) => a.turn - b.turn)
  const delays = new Array<number>(specs.length)
  order.forEach((item, rank) => {
    const spread = rank / Math.max(1, specs.length - 1)
    delays[item.index] = spread * 0.14 + rand() * 0.012
  })
  return delays
}

interface Draft {
  angle: number
  aim: number
  length: number
  tipR: number
  reach: number
  delay: number
  id: number
}

interface Frame {
  W: number
  H: number
  scene: Scene
  minSide: number
  minLength: number
  padding: number
  shape: ShapeKind
}

const placementCache = new Map<string, Arrow[]>()

function arrowsFor(W: number, H: number, scene: Scene, seed: number, count: number, shape: ShapeKind): Arrow[] {
  const key = [
    W,
    H,
    seed,
    count,
    shape,
    scene.focusX.toFixed(1),
    scene.focusY.toFixed(1),
    scene.left.toFixed(1),
    scene.top.toFixed(1),
    scene.right.toFixed(1),
    scene.bottom.toFixed(1),
  ].join('|')
  const hit = placementCache.get(key)
  if (hit) return hit
  const placed = placeArrows(W, H, scene, seed, count, shape)
  placementCache.set(key, placed)
  if (placementCache.size > 16) {
    const first = placementCache.keys().next().value
    if (first) placementCache.delete(first)
  }
  return placed
}

/**
 * Every arrow is kept. Tips start on the rim, then any pair whose outlines
 * meet — including the wiggle and the inward overshoot — is pushed apart.
 * Arrows only move inward when that still leaves a gap.
 */
function placeArrows(W: number, H: number, scene: Scene, seed: number, count: number, shape: ShapeKind): Arrow[] {
  const specs = buildSpecs(seed, count)
  const minSide = Math.min(W, H)
  const frame: Frame = {
    W,
    H,
    scene,
    minSide,
    minLength: minSide * MIN_ARROW,
    padding: Math.max(8, minSide * 0.014),
    shape,
  }
  const drafts: Draft[] = specs.map((spec, index) => {
    const length = Math.max(frame.minLength, minSide * spec.size)
    const lim = tipLimits(frame, spec.angle, length)
    return {
      angle: wrap(spec.angle),
      aim: spec.aim,
      length,
      tipR: Math.max(lim.minTip, lim.maxTip),
      reach: spec.reach,
      delay: 0,
      id: (seed + index * 13) >>> 0,
    }
  })

  const homes = drafts.map((draft) => draft.angle)
  const desired = drafts.map((draft) => draft.length)
  for (let scale = 1; scale >= 0.28; scale -= 0.04) {
    drafts.forEach((draft, index) => {
      draft.angle = homes[index]
      draft.length = desired[index] * scale
    })
    spread(frame, drafts)
    clearLockup(frame, drafts)
    if (!crowdedRing(frame, drafts) && !colliding(frame, drafts).length) break
  }
  settleInward(frame, drafts)
  if (colliding(frame, drafts).length) {
    for (const draft of drafts) {
      const lim = tipLimits(frame, draft.angle, draft.length)
      draft.tipR = Math.max(lim.minTip, lim.maxTip)
    }
    clearLockup(frame, drafts)
  }
  matchBottomClearance(frame, drafts)
  const delays = delaysFor(
    drafts.map((draft) => ({ angle: draft.angle, reach: draft.reach, size: draft.length / minSide, aim: draft.aim })),
    mulberry32(seed ^ 0x9e3779b9),
  )
  return drafts.map((draft, index) => toArrow(frame, draft, delays[index]))
}

/**
 * Spaces arrows by the width of each outline at the radius it will sit at,
 * so a large arrow that belongs near the logo keeps enough room.
 */
function spread(frame: Frame, drafts: Draft[]) {
  const order = drafts
    .map((draft, index) => ({ index, angle: draft.angle }))
    .sort((a, b) => a.angle - b.angle)
    .map((item) => item.index)
  const start = drafts[order[0]].angle

  for (let round = 0; round < 4; round++) {
    for (const draft of drafts) draft.tipR = goalTip(frame, draft)
    const spans = drafts.map((draft) => angleSpan(frame, draft))
    const minStep: number[] = []
    let sum = 0
    for (let k = 0; k < order.length; k++) {
      const i = order[k]
      const j = order[(k + 1) % order.length]
      const radius = Math.max(40, Math.min(drafts[i].tipR, drafts[j].tipR))
      const step = Math.max(0.02, spans[i].max - spans[j].min + frame.padding / radius)
      minStep.push(step)
      sum += step
    }
    const fit = Math.min(1, (Math.PI * 2) / sum)
    const extra = fit >= 1 ? (Math.PI * 2 - sum) / order.length : 0
    let angle = start
    for (let k = 0; k < order.length; k++) {
      drafts[order[k]].angle = wrap(angle)
      angle += minStep[k] * fit + extra
    }
  }
  for (const draft of drafts) draft.tipR = goalTip(frame, draft)
}

/** True when an arrow is longer than the ray it sits on. */
function crowdedRing(frame: Frame, drafts: Draft[]): boolean {
  return drafts.some((draft) => {
    const lim = tipLimits(frame, draft.angle, draft.length)
    return lim.maxTip < lim.minTip + 1
  })
}

function angleSpan(frame: Frame, draft: Draft): { min: number; max: number } {
  const poly = occupied(frame, draft)
  let min = 0
  let max = 0
  const { focusX, focusY } = frame.scene
  for (const point of poly) {
    const delta = wrapSigned(Math.atan2(point.y - focusY, point.x - focusX) - draft.angle)
    min = Math.min(min, delta)
    max = Math.max(max, delta)
  }
  return { min, max }
}

function colliding(frame: Frame, drafts: Draft[]): number[] {
  const polys = drafts.map((draft) => occupied(frame, draft))
  const block = lockupPoly(frame.scene)
  const hit = new Set<number>()
  for (let i = 0; i < drafts.length; i++) {
    if (pushOut(block, polys[i], frame.padding * 0.65)) hit.add(i)
    for (let j = i + 1; j < drafts.length; j++) {
      if (!pushOut(polys[i], polys[j], frame.padding)) continue
      hit.add(i)
      hit.add(j)
    }
  }
  return [...hit]
}

/** Ease shorter arrows inward, stopping at the last radius that still clears. */
function settleInward(frame: Frame, drafts: Draft[]) {
  const order = drafts
    .map((draft, index) => ({ index, reach: draft.reach }))
    .sort((a, b) => a.reach - b.reach)
  for (const item of order) {
    const draft = drafts[item.index]
    const lim = tipLimits(frame, draft.angle, draft.length)
    const goal = goalTip(frame, draft)
    if (goal >= draft.tipR - 1) continue
    let best = draft.tipR
    let lo = Math.max(lim.minTip, goal)
    let hi = draft.tipR
    for (let step = 0; step < 10; step++) {
      draft.tipR = (lo + hi) / 2
      if (crowded(frame, drafts, item.index)) lo = draft.tipR
      else {
        best = draft.tipR
        hi = draft.tipR
      }
    }
    draft.tipR = best
  }
}

function crowded(frame: Frame, drafts: Draft[], index: number): boolean {
  const poly = occupied(frame, drafts[index])
  if (pushOut(lockupPoly(frame.scene), poly, frame.padding * 0.65)) return true
  for (let other = 0; other < drafts.length; other++) {
    if (other === index) continue
    if (pushOut(poly, occupied(frame, drafts[other]), frame.padding)) return true
  }
  return false
}

/**
 * How far the tip may sit. The inner limit is outside the logo and mark.
 * The outer limit is the frame, so a downward arrow may pass behind the toolbar.
 */
function tipLimits(frame: Frame, angle: number, length: number): { minTip: number; maxTip: number } {
  const { scene, W, H, minSide } = frame
  const safe = rayToRect(scene.focusX, scene.focusY, angle, scene.left, scene.top, scene.right, scene.bottom)
  const stage = rayToRect(scene.focusX, scene.focusY, angle, 0, 0, W, H)
  return { minTip: safe + minSide * 0.045, maxTip: stage - length * 0.62 }
}

/** Where this arrow wants its tip: 0 on the lockup, 1 out by the frame. */
function goalTip(frame: Frame, draft: Draft): number {
  const lim = tipLimits(frame, draft.angle, draft.length)
  return lim.minTip + Math.max(0, lim.maxTip - lim.minTip) * draft.reach
}

/**
 * Pull the inner arrows under the logo outward or inward until the gap matches
 * the gap between the nearest shape and the top of the Made with tldraw mark.
 */
function matchBottomClearance(frame: Frame, drafts: Draft[]) {
  const clearance = gapAboveMark(frame, drafts)
  if (!Number.isFinite(clearance)) return
  const { scene } = frame
  const logoBottom = scene.logoH > 0 ? scene.logoY + scene.logoH : scene.badgeY + scene.badge.h
  const target = logoBottom + clearance
  const order = drafts
    .map((draft, index) => ({ index, down: Math.sin(draft.angle) }))
    .filter((item) => item.down > 0.55 && drafts[item.index].reach <= 0.5)
    .sort((a, b) => b.down - a.down)
  for (const item of order) {
    const draft = drafts[item.index]
    const lim = tipLimits(frame, draft.angle, draft.length)
    let best = draft.tipR
    let lo = lim.minTip
    let hi = draft.tipR
    for (let step = 0; step < 12; step++) {
      draft.tipR = (lo + hi) / 2
      const top = closestYInSpan(frame, draft, scene.logoX, scene.logoX + scene.logoW, logoBottom)
      if (crowded(frame, drafts, item.index) || top < target) lo = draft.tipR
      else {
        best = draft.tipR
        hi = draft.tipR
      }
    }
    draft.tipR = best
  }
}

/** Distance from the top of the mark to the nearest arrow sitting above it. */
function gapAboveMark(frame: Frame, drafts: Draft[]): number {
  const { scene } = frame
  const left = scene.badgeX
  const right = scene.badgeX + scene.badge.w
  let best = Infinity
  for (const draft of drafts) {
    for (const point of occupied(frame, draft)) {
      if (point.y >= scene.badgeY || point.x < left || point.x > right) continue
      best = Math.min(best, scene.badgeY - point.y)
    }
  }
  return best
}

/** Nearest outline point below `floor` and inside the horizontal span. */
function closestYInSpan(frame: Frame, draft: Draft, left: number, right: number, floor: number): number {
  let y = Infinity
  for (const point of occupied(frame, draft)) {
    if (point.x < left || point.x > right || point.y < floor) continue
    y = Math.min(y, point.y)
  }
  return y
}

/** Move any arrow whose body meets the logo or mark outward until it clears. */
function clearLockup(frame: Frame, drafts: Draft[]) {
  const block = lockupPoly(frame.scene)
  const gap = frame.padding * 0.65
  for (const draft of drafts) {
    for (let step = 0; step < 16; step++) {
      if (!pushOut(block, occupied(frame, draft), gap)) break
      const lim = tipLimits(frame, draft.angle, draft.length)
      if (draft.tipR >= lim.maxTip - 2) break
      draft.tipR = Math.min(lim.maxTip, draft.tipR + Math.max(6, frame.minSide * 0.012))
    }
  }
}

function toArrow(frame: Frame, draft: Draft, delay: number): Arrow {
  const { scene, W, H } = frame
  const tipX = scene.focusX + Math.cos(draft.angle) * draft.tipR
  const tipY = scene.focusY + Math.sin(draft.angle) * draft.tipR
  const far = rayToRect(scene.focusX, scene.focusY, draft.angle, -draft.length, -draft.length, W + draft.length, H + draft.length)
  return {
    tipX,
    tipY,
    angle: draft.angle,
    aim: draft.aim,
    length: draft.length,
    tipR: draft.tipR,
    travel: Math.max(draft.length, far - draft.tipR) + draft.length * 0.35,
    delay,
    id: draft.id,
  }
}

interface Vec {
  x: number
  y: number
}

/** Resting outline. A gap is added on top so the wiggle and the stroke stay clear. */
function occupied(frame: Frame, draft: Draft): Vec[] {
  return convexHull(arrowPoints(toArrow(frame, draft, 0), 0, 0, frame.shape))
}

function arrowPoints(arrow: Arrow, wobble: number, radial: number, shape: ShapeKind): Vec[] {
  const local = outline(shape, arrow.length)
  const point = arrow.angle + Math.PI + arrow.aim + wobble
  const cos = Math.cos(point)
  const sin = Math.sin(point)
  const tipX = arrow.tipX + Math.cos(arrow.angle) * radial
  const tipY = arrow.tipY + Math.sin(arrow.angle) * radial
  return local.map(([x, y]) => {
    const dx = x - arrow.length
    const dy = y
    return { x: tipX + dx * cos - dy * sin, y: tipY + dx * sin + dy * cos }
  })
}

function lockupPoly(scene: Scene): Vec[] {
  return [
    { x: scene.left, y: scene.top },
    { x: scene.right, y: scene.top },
    { x: scene.right, y: scene.bottom },
    { x: scene.left, y: scene.bottom },
  ]
}

/** Smallest move that puts `b` padding away from `a`, or null when it already is. */
function pushOut(a: Vec[], b: Vec[], padding: number): Vec | null {
  let best = Infinity
  let mx = 0
  let my = 0
  const polys = [a, b]
  for (let p = 0; p < 2; p++) {
    const poly = polys[p]
    for (let i = 0; i < poly.length; i++) {
      const next = poly[(i + 1) % poly.length]
      let ax = next.y - poly[i].y
      let ay = poly[i].x - next.x
      const len = Math.hypot(ax, ay)
      if (len < 1e-6) continue
      ax /= len
      ay /= len
      let aMin = Infinity
      let aMax = -Infinity
      let bMin = Infinity
      let bMax = -Infinity
      for (const point of a) {
        const t = point.x * ax + point.y * ay
        aMin = Math.min(aMin, t)
        aMax = Math.max(aMax, t)
      }
      for (const point of b) {
        const t = point.x * ax + point.y * ay
        bMin = Math.min(bMin, t)
        bMax = Math.max(bMax, t)
      }
      const penetration = Math.min(aMax, bMax) - Math.max(aMin, bMin) + padding
      if (penetration <= 0) return null
      if (penetration < best) {
        best = penetration
        const dir = aMin + aMax < bMin + bMax ? 1 : -1
        mx = ax * penetration * dir
        my = ay * penetration * dir
      }
    }
  }
  return { x: mx, y: my }
}

function convexHull(points: Vec[]): Vec[] {
  const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y)
  const cross = (o: Vec, a: Vec, b: Vec) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec[] = []
  for (const point of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop()
    lower.push(point)
  }
  const upper: Vec[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const point = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop()
    upper.push(point)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

interface LockupWindow {
  enterStart: number
  enterEnd: number
  exitStart: number
  exitEnd: number
}

/** Logo is fully in once the last arrow has landed, and clear again once they have left. */
function lockupWindow(arrows: Arrow[]): LockupWindow {
  let enterStart = 1
  let enterEnd = 0
  let exitStart = 1
  let exitEnd = 0
  for (const arrow of arrows) {
    const window = arrowWindow(arrow.delay)
    enterStart = Math.min(enterStart, window.enter0)
    enterEnd = Math.max(enterEnd, window.enter1)
    exitStart = Math.min(exitStart, window.exit0)
    exitEnd = Math.max(exitEnd, window.exit1)
  }
  return { enterStart, enterEnd, exitStart, exitEnd }
}

/**
 * Rises across the whole entry and hits 1 only when the last arrow has finished
 * entering and is resting. It stays full while the arrows leave, then drops
 * in the last moment so the next entrance follows straight on.
 */
function logoOpacity(phase: number, arrows: Arrow[]): number {
  if (!arrows.length) return 1
  const { enterStart, enterEnd, exitStart, exitEnd } = lockupWindow(arrows)
  if (enterEnd <= enterStart) return phase >= enterEnd && phase < exitStart ? 1 : 0
  if (phase <= enterStart || phase >= exitEnd) return 0
  if (phase < enterEnd) return easeInQuad((phase - enterStart) / (enterEnd - enterStart))
  if (phase < exitEnd) return leaveFade(phase, exitEnd)
  return 0
}

/** The mark appears only once the logo is already at full opacity, then leaves with it. */
function badgeOpacity(phase: number, arrows: Arrow[]): number {
  if (!arrows.length) return 1
  const { enterEnd, exitEnd } = lockupWindow(arrows)
  const fade = 0.07
  if (phase < enterEnd || phase >= exitEnd) return 0
  if (phase < enterEnd + fade) return smoothstep(enterEnd, enterEnd + fade, phase)
  return leaveFade(phase, exitEnd)
}

/** Holds at full opacity, then drops across the last moment of the exit. */
function leaveFade(phase: number, exitEnd: number): number {
  const span = 0.06
  const start = exitEnd - span
  if (phase <= start) return 1
  return 1 - (phase - start) / span
}

/** 0 is off screen, 1 is the resting pose. Entrance overshoots by a few pixels. */
function flyProgress(phase: number, delay: number): number {
  const { enter0, enter1, exit0, exit1 } = arrowWindow(delay)
  if (phase < enter0 || phase >= exit1) return 0
  if (phase < enter1) return easeOutBack((phase - enter0) / (enter1 - enter0))
  if (phase < exit0) return 1
  return 1 - easeInCubic((phase - exit0) / (exit1 - exit0))
}

function arrowWindow(delay: number) {
  const enter0 = delay
  const enter1 = enter0 + 0.16
  const exit0 = 0.8 + delay * 0.3
  const exit1 = exit0 + 0.12
  return { enter0, enter1, exit0, exit1 }
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  arrow: Arrow,
  progress: number,
  seconds: number,
  shape: ShapeKind,
  color: string,
) {
  const excess = Math.max(0, progress - 1)
  const approach = 1 - Math.min(progress, 1)
  const overshoot = arrow.length * 0.045
  const outward = approach * arrow.travel - excess * overshoot
  const settled = smoothstep(0.78, 1, Math.min(progress, 1))
  const freq = 1.45 + hash(arrow.id + 70) * 0.55
  const seed = hash(arrow.id + 90) * Math.PI * 2
  const wave = Math.sin(seconds * Math.PI * 2 * freq + seed)
  const wobble = (wave * 0.05 + Math.sin(seconds * Math.PI * 2 * freq * 0.5 + seed * 1.3) * 0.02) * settled
  const nudge = wave * arrow.length * 0.03 * settled

  const base = arrow.angle + Math.PI + arrow.aim
  const tipR = arrow.tipR + outward - nudge
  const tipX = arrow.tipX + Math.cos(arrow.angle) * (tipR - arrow.tipR)
  const tipY = arrow.tipY + Math.sin(arrow.angle) * (tipR - arrow.tipR)
  // The shape is symmetric about its shaft, so the centre is halfway along it.
  const centerX = tipX - Math.cos(base) * (arrow.length / 2)
  const centerY = tipY - Math.sin(base) * (arrow.length / 2)

  ctx.save()
  ctx.translate(centerX, centerY)
  ctx.rotate(base + wobble)
  ctx.translate(-arrow.length / 2, 0)
  traceShape(ctx, shape, arrow.length)
  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = arrow.length * strokeOf(shape)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.restore()
}

type Pt = [number, number]

/** Source stroke width over the shape's length, so the 5px stroke scales with it. */
function strokeOf(shape: ShapeKind): number {
  if (shape === 'heart') return 5 / 183.6
  if (shape === 'star') return 5 / 168.4498
  return 5 / 200
}

/** Local outline. The tip sits at (length, 0) and the back at x = 0, matching the arrow. */
function outline(shape: ShapeKind, length: number): Pt[] {
  if (shape === 'heart') return heartOutline(length)
  if (shape === 'star') return STAR.map(([x, y]) => starLocal(x, y, length))
  const u = length / 200
  const neck = length - 76 * u
  const head = 100 * u
  const shaft = 68 * u
  return [
    [length, 0],
    [neck, head],
    [neck, shaft],
    [0, shaft],
    [0, -shaft],
    [neck, -shaft],
    [neck, -head],
  ]
}

function traceShape(ctx: CanvasRenderingContext2D, shape: ShapeKind, length: number) {
  ctx.beginPath()
  if (shape === 'heart') {
    const start = heartLocal(85, 170, length)
    ctx.moveTo(start[0], start[1])
    for (const [a, b, c] of HEART_CUBICS) {
      const c1 = heartLocal(a[0], a[1], length)
      const c2 = heartLocal(b[0], b[1], length)
      const p = heartLocal(c[0], c[1], length)
      ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p[0], p[1])
    }
  } else if (shape === 'star') {
    const [start, ...rest] = STAR.map(([x, y]) => starLocal(x, y, length))
    ctx.moveTo(start[0], start[1])
    for (const point of rest) ctx.lineTo(point[0], point[1])
  } else {
    for (const [x, y] of outline('arrow', length)) {
      if (x === length && y === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }
  ctx.closePath()
}

/** Heart from the tldraw shape. The point is at the bottom of the source path. */
const HEART_CUBICS: Array<[Pt, Pt, Pt]> = [
  [[63.75, 127.5], [0, 106.25], [0, 51]],
  [[0, -13.6], [78.625, -13.6], [85, 38.25]],
  [[91.375, -13.6], [170, -13.6], [170, 51]],
  [[170, 106.25], [106.25, 127.5], [85, 170]],
]

function heartLocal(x: number, y: number, length: number): Pt {
  const u = length / 183.6
  return [(y + 13.6) * u, (x - 85) * u]
}

function heartOutline(length: number): Pt[] {
  const points: Pt[] = [heartLocal(85, 170, length)]
  const cubics: Array<[Pt, Pt, Pt, Pt]> = [
    [[85, 170], [63.75, 127.5], [0, 106.25], [0, 51]],
    [[0, 51], [0, -13.6], [78.625, -13.6], [85, 38.25]],
    [[85, 38.25], [91.375, -13.6], [170, -13.6], [170, 51]],
    [[170, 51], [170, 106.25], [106.25, 127.5], [85, 170]],
  ]
  for (const [a, b, c, d] of cubics) {
    for (let i = 1; i <= 6; i++) {
      const t = i / 6
      const u = 1 - t
      const x = u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0]
      const y = u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]
      points.push(heartLocal(x, y, length))
    }
  }
  return points
}

/** Star from the tldraw shape. The top point aims at the logo. */
const STAR: Pt[] = [
  [85, 0],
  [111.2035, 55.4502],
  [169.7964, 64.3421],
  [127.3982, 107.5041],
  [137.407, 168.4498],
  [85, 139.6752],
  [32.593, 168.4498],
  [42.6018, 107.5041],
  [0.2036, 64.3421],
  [58.7965, 55.4502],
]

function starLocal(x: number, y: number, length: number): Pt {
  const u = length / 168.4498
  return [(168.4498 - y) * u, (x - 85) * u]
}

function measureBadge(h: number): BadgeMetrics {
  return { w: h * BADGE_ASPECT, h }
}

function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, badge: BadgeMetrics, theme: ThemeColors) {
  const image = theme.background === themes.dark.background ? badgeWhite : badgeImage
  if (!image) return
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, x, y, badge.w, badge.h)
  ctx.restore()
}

function rayToRect(
  cx: number,
  cy: number,
  angle: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): number {
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  let t = Infinity
  if (dx > 1e-6) t = Math.min(t, (right - cx) / dx)
  else if (dx < -1e-6) t = Math.min(t, (left - cx) / dx)
  if (dy > 1e-6) t = Math.min(t, (bottom - cy) / dy)
  else if (dy < -1e-6) t = Math.min(t, (top - cy) / dy)
  return Number.isFinite(t) ? Math.max(0, t) : 0
}

function easeOutBack(t: number): number {
  const c1 = 1.35
  const c3 = c1 + 1
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2
}

function easeInQuad(t: number): number {
  return t * t
}

function easeInCubic(t: number): number {
  return t * t * t
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function deg(degrees: number): number {
  return (degrees * Math.PI) / 180
}

function wrap(radians: number): number {
  const t = radians % (Math.PI * 2)
  return t < 0 ? t + Math.PI * 2 : t
}

function wrapSigned(radians: number): number {
  const t = wrap(radians)
  return t > Math.PI ? t - Math.PI * 2 : t
}

function clamp(v: number): number {
  return Math.max(0, Math.min(1, v))
}

