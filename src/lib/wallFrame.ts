import { prepareLogo, type PreparedLogo } from './logo'
import { drawTldrawToolbar } from './penToolbar'
import { introWhenOf, LOOP_SECONDS, PEN_CAPTION_LIMIT, wallSeedOf, type IntroWhen, type Settings } from './types'

const CANVAS = '#F9FAFB'
const CARD = '#FFFFFF'
const BORDER = '#E4E5E9'
const SELECT_BORDER = '#2F80ED'
const LABEL = '#5A5F64'
const UI_FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif'

/** Frame height as a fraction of the short side. Width is 16:9. */
const FRAME_H = 1 / 3.2
/** Even gutter around every frame, as a fraction of the short side. */
const GAP = 1 / 11
/** 5×5 wall: the centre frame plus 24 logos, one each. */
const GRID = 2
/** Wall marks share this fraction of a frame's area, then get clamped. */
const LOGO_AREA = 0.12

/** Opens on the wall, zooms in, types the intro, then the logo is dragged in. */
const T_ZOOM_IN = 0.45
const T_CLOSE = 1.72
const T_ENTER = 2.85
const T_DROP = 3.55
const T_SETTLED = 3.8
const T_CURSOR = 4.25
const T_ZOOM_OUT = 6.8
const T_LOGO_GONE = 7.4

/** Browser move cursor. The white shape is the built-in edge, then the black arrows. */
const MOVE_CURSOR_EDGE = new Path2D(
  'm19 14h1v1h-1zm1 6h-1v-1h1zm-5-5h-1v-1h1zm0 5h-1v-1h1zm2-10.987-7.985 7.988 5.222 5.221 2.763 2.763 7.984-7.985z',
)
const MOVE_CURSOR = [
  'm23.5664 16.9971-2.557-2.809v1.829h-4.009-4.001v-1.829l-2.571 2.809 2.572 2.808-.001-1.808h4.001 4.009l-.001 1.808z',
  'm17.9873 17h.013v-4.001l1.807.001-2.807-2.571-2.809 2.57h1.809v4.001h.008v4.002l-1.828-.001 2.807 2.577 2.805-2.576h-1.805z',
].map((d) => new Path2D(d))
const MOVE_BOX = 32
const MOVE_HOT = 16

interface Mark {
  image: CanvasImageSource
  width: number
  height: number
}

interface Slot {
  col: number
  row: number
}

interface FrameBox {
  frameW: number
  frameH: number
  gapX: number
  gapY: number
  pitchX: number
  pitchY: number
  zoomIn: number
  zoomOut: number
  slots: Slot[]
}

interface Pt {
  x: number
  y: number
}

let marks: Mark[] | null = null
let loading: Promise<Mark[]> | null = null

/** Files in public/wall. Served at /wall, so they stay out of the JS bundle. */
const WALL_FILES = [
  'alai.svg',
  'aries.svg',
  'autodesk.svg',
  'bigpi.svg',
  'blackrock.svg',
  'brisk.svg',
  'cadchat.svg',
  'clickup.svg',
  'dirac.svg',
  'genio.svg',
  'google-stitch.svg',
  'google.svg',
  'grow-therapy.svg',
  'honeycomb.svg',
  'jam.svg',
  'legend-keeper.svg',
  'lovable.svg',
  'luma.svg',
  'matilda.svg',
  'mobbin.svg',
  'padlet.svg',
  'replit.svg',
  'runway.svg',
  'schoolai.svg',
]

/** Resolves once the wall marks can be drawn. Missing files are skipped. */
export function whenWallReady(): Promise<void> {
  return loadMarks().then(() => undefined)
}

function loadMarks(): Promise<Mark[]> {
  if (marks) return Promise.resolve(marks)
  if (!loading) {
    const base = import.meta.env.BASE_URL
    loading = Promise.all(WALL_FILES.map((file) => loadMark(`${base}wall/${file}`))).then((loaded) => {
      marks = loaded.filter((mark): mark is Mark => mark !== null)
      return marks
    })
  }
  return loading
}

async function loadMark(url: string): Promise<Mark | null> {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const prepared = await prepareLogo(await response.blob())
    return { image: prepared.image, width: prepared.width, height: prepared.height }
  } catch {
    return null
  }
}

void loadMarks()

/**
 * Logo wall. The camera opens on the wall, zooms in to the empty centre
 * card, then a cursor drops the customer's logo onto it and pulls back out.
 *
 *   0.00–0.45  hold on the wall, centre frame empty
 *   0.45–1.72  zoom in to the empty centre card
 *   2.00–2.73  intro types on after the zoom, when timing is Before
 *   2.85–3.55  cursor carries the logo in (After brings this forward to 1.72)
 *   3.55–3.80  drop, then the pointer leaves
 *   3.80–6.80  hold on the new logo
 *   6.80–7.40  zoom out begins and the new logo fades out
 *   7.40–8.00  zoom out to the empty wall, arriving at rest
 *
 * Frames are 16:9, and square on the 1:1 export so the 5×5 fills that frame.
 * The wide shot is one 5×5 grid: 24 wall logos and the
 * customer's frame. Every export size covers that grid and crops the edges,
 * so a logo is never repeated. t = 8s is the same picture as t = 0.
 */
export function renderWallFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  phase: number,
  settings: Settings,
  logo: PreparedLogo | null,
) {
  const p = ((phase % 1) + 1) % 1
  const t = p * LOOP_SECONDS
  const box = frameBox(W, H)
  const zoom = zoomAt(t, box.zoomIn, box.zoomOut)

  ctx.save()
  ctx.fillStyle = CANVAS
  ctx.fillRect(0, 0, W, H)
  ctx.imageSmoothingQuality = 'high'

  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.scale(zoom, zoom)

  const when = introWhenOf(settings.introWhen)
  const beats = beatsFor(when)
  const carried = logo && logo.width > 0 && logo.height > 0 ? fitCustomer(logo, settings.logoScale, box) : null
  const travel = carried && carried.w > 0 ? flightPath(W, zoom, box.frameH, carried.w) : null
  const at = travel ? (t >= beats.enter && t < beats.drop ? quad(travel.start, travel.ctrl, travel.end, flightU(t, beats)) : travel.end) : null
  drawCards(ctx, W, H, box, zoom, at && carried ? frameIsTargeted(t, at, carried, box, beats) : false)
  drawWallMarks(ctx, box, wallMarkOpacity(t), wallSeedOf(settings.wallSeed))
  drawCustomerLabel(ctx, W, box, settings.captionText, t, zoom, when, beats)

  ctx.restore()

  drawTldrawToolbar(ctx, W, H, 'select', 0, 'rectangle')

  if (logo && carried && travel && at && carried.w > 0) {
    const opacity = customerOpacity(t, beats)
    if (opacity > 0.001) drawCustomer(ctx, logo, at, carried, W, H, zoom, t, opacity, beats)
    if (t >= beats.enter && t < beats.cursor) drawCarriedCursor(ctx, W, H, zoom, travel, t, beats)
  }

  ctx.restore()
}

function frameBox(W: number, H: number): FrameBox {
  const short = Math.min(W, H)
  const square = Math.abs(W - H) / Math.min(W, H) < 0.04
  const frameH = short * FRAME_H
  // 16:9 cards in a 5×5 make a wide block, so the square export uses square cards and the grid fills the frame.
  const frameW = square ? frameH : frameH * (16 / 9)
  const gapX = short * GAP
  const gapY = short * GAP
  const pitchX = frameW + gapX
  const pitchY = frameH + gapY
  // 16:9 keeps the frame at 70% of the height. Wider videos fit the width.
  // Tall videos (9:16) would still show the logos above and below at that fit,
  // so the close-up pushes those logos to the edge. The customer logo stays on screen.
  const fitWidth = (0.84 * W) / frameW
  const fitHeight = (0.7 * H) / frameH
  const neighborTop = pitchY - frameH * 0.28
  let zoomIn = Math.min(W / (frameW * 0.74), Math.max(Math.min(fitWidth, fitHeight), H / (2 * neighborTop)))
  // 4:3 still catches the stroke of the frames above and below. Zoom in past
  // that edge when the customer frame, its label, and its logo still fit.
  const neighborEdge = pitchY - frameH / 2 - gapY * 0.15
  const hideNeighbors = H / (2 * neighborEdge)
  const labelSafe = H / (2 * (frameH / 2 + gapY * 0.32))
  const frameSafe = (0.92 * W) / frameW
  if (hideNeighbors <= frameSafe && hideNeighbors <= labelSafe) zoomIn = Math.max(zoomIn, hideNeighbors)
  const slots = gridSlots()
  // Cover the viewport with the 5×5. The longer side crops; no extra frames.
  const span = GRID * 2 + 1
  const gridW = span * frameW + (span - 1) * gapX
  const gridH = span * frameH + (span - 1) * gapY
  const zoomOut = Math.max(W / gridW, H / gridH) * 1.01
  return { frameW, frameH, gapX, gapY, pitchX, pitchY, zoomIn, zoomOut, slots }
}

/** 5×5. The centre cell is the customer. */
function gridSlots(): Slot[] {
  const slots: Slot[] = []
  for (let row = -GRID; row <= GRID; row++) {
    for (let col = -GRID; col <= GRID; col++) slots.push({ col, row })
  }
  return slots
}

function zoomAt(t: number, zoomIn: number, zoomOut: number): number {
  if (t <= T_ZOOM_IN || t >= 8) return zoomOut
  if (t < T_CLOSE) {
    const inward = easeInOutCubic((t - T_ZOOM_IN) / (T_CLOSE - T_ZOOM_IN))
    if (inward > 0.999) return zoomIn
    return lerp(zoomOut, zoomIn, inward)
  }
  if (t <= T_ZOOM_OUT) return zoomIn
  const back = easeInOutSine((t - T_ZOOM_OUT) / (8 - T_ZOOM_OUT))
  // The last frames of the ease are already at rest. Snap so the encoded
  // frame before the loop matches t = 0 exactly.
  if (back > 0.999) return zoomOut
  return lerp(zoomIn, zoomOut, back)
}

interface Beats {
  enter: number
  drop: number
  settled: number
  cursor: number
}

/** After skips the blank hold, so the logo enters as the close-up lands. */
function beatsFor(when: IntroWhen): Beats {
  if (when === 'after') {
    const enter = T_CLOSE
    return {
      enter,
      drop: enter + (T_DROP - T_ENTER),
      settled: enter + (T_SETTLED - T_ENTER),
      cursor: enter + (T_CURSOR - T_ENTER),
    }
  }
  return { enter: T_ENTER, drop: T_DROP, settled: T_SETTLED, cursor: T_CURSOR }
}

function customerOpacity(t: number, beats: Beats): number {
  if (t < beats.enter || t >= T_LOGO_GONE) return 0
  if (t < T_ZOOM_OUT) return 1
  return 1 - easeInOutCubic((t - T_ZOOM_OUT) / (T_LOGO_GONE - T_ZOOM_OUT))
}

function flightU(t: number, beats: Beats): number {
  return easeInOutCubic((t - beats.enter) / (beats.drop - beats.enter))
}

function flightPath(W: number, zoom: number, frameH: number, logoW: number) {
  const carriedW = logoW * 1.04
  const start = { x: W / (2 * zoom) + carriedW / 2, y: frameH * 0.12 }
  const end = { x: 0, y: 0 }
  const ctrl = { x: start.x * 0.46, y: -frameH * 0.28 }
  return { start, ctrl, end }
}

function drawCards(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  box: FrameBox,
  zoom: number,
  targeted: boolean,
) {
  const border = Math.max(Math.min(W, H) / 640, 1 / box.zoomIn)

  ctx.fillStyle = CARD
  ctx.strokeStyle = BORDER
  ctx.lineWidth = border
  for (const slot of box.slots) {
    const { x, y } = frameOrigin(slot.col, slot.row, box)
    ctx.fillRect(x, y, box.frameW, box.frameH)
    ctx.strokeRect(x, y, box.frameW, box.frameH)
  }

  if (!targeted) return
  const { x, y } = frameOrigin(0, 0, box)
  ctx.strokeStyle = SELECT_BORDER
  ctx.lineWidth = Math.max(border, 2.25 / zoom)
  ctx.strokeRect(x, y, box.frameW, box.frameH)
}

/** The empty centre frame turns blue while the carried logo is over it, until the drop. */
function frameIsTargeted(t: number, at: Pt, fitted: { w: number; h: number }, box: FrameBox, beats: Beats): boolean {
  if (t < beats.enter || t >= beats.drop) return false
  const scale = carryScale(t, beats)
  const w = fitted.w * scale
  const h = fitted.h * scale
  const left = at.x - w / 2
  const top = at.y - h / 2
  const frameLeft = -box.frameW / 2
  const frameTop = -box.frameH / 2
  return left < frameLeft + box.frameW && left + w > frameLeft && top < frameTop + box.frameH && top + h > frameTop
}

/**
 * Other marks stay at half strength until they are actually on screen, then
 * ease to full as the zoom settles on the wall. They ease back to half at
 * the start of the zoom-in, while the wall is still in frame. The customer
 * logo is drawn separately and stays solid.
 */
function wallMarkOpacity(t: number): number {
  const downEnd = T_ZOOM_IN + 0.7
  const upStart = T_ZOOM_OUT + 0.2
  if (t <= T_ZOOM_IN) return 1
  if (t < downEnd) return lerp(1, 0.5, easeInOutCubic((t - T_ZOOM_IN) / (downEnd - T_ZOOM_IN)))
  if (t <= upStart) return 0.5
  const up = easeInOutCubic((t - upStart) / (8 - upStart))
  if (up > 0.999) return 1
  return lerp(0.5, 1, up)
}

function drawWallMarks(ctx: CanvasRenderingContext2D, box: FrameBox, opacity: number, seed: number) {
  const loaded = marks
  if (!loaded || loaded.length === 0) return
  const placed = shuffledMarks(loaded, seed)

  ctx.save()
  ctx.globalAlpha = opacity
  let slot = 0
  for (const cell of box.slots) {
    if (cell.col === 0 && cell.row === 0) continue
    const mark = placed[slot++]
    if (!mark) continue
    const fitted = fitByArea(mark.width, mark.height, box, LOGO_AREA)
    if (fitted.w <= 0) continue
    const { x, y } = frameOrigin(cell.col, cell.row, box)
    ctx.drawImage(mark.image, x + (box.frameW - fitted.w) / 2, y + (box.frameH - fitted.h) / 2, fitted.w, fitted.h)
  }
  ctx.restore()
}

/** Only the customer's frame is labelled. The line types on before or after the logo lands. */
function drawCustomerLabel(
  ctx: CanvasRenderingContext2D,
  W: number,
  box: FrameBox,
  caption: string,
  t: number,
  zoom: number,
  when: IntroWhen,
  beats: Beats,
) {
  const text = caption.trim().slice(0, PEN_CAPTION_LIMIT)
  const timing = typeWindow(when, beats)
  const shown = typedCaption(text, t, timing)
  const opacity = labelOpacity(t)
  if (!shown || opacity < 0.001) return
  const { x, y } = frameOrigin(0, 0, box)
  let size = Math.min(box.gapY * 0.21, box.frameH * 0.08)
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.fillStyle = LABEL
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.font = `500 ${size}px ${UI_FONT}`
  const fullWidth = ctx.measureText(text).width
  if (fullWidth > box.frameW && fullWidth > 0) {
    size *= box.frameW / fullWidth
    ctx.font = `500 ${size}px ${UI_FONT}`
  }
  // On a tall close-up the frame is wider than the screen. Keep the label inside the view.
  const visibleLeft = -W / (2 * box.zoomIn) + box.gapX * 0.12
  const left = Math.max(x, visibleLeft)
  const baseline = y - box.gapY * 0.06
  ctx.fillText(shown, left, baseline)
  if (shown.length < text.length && Math.sin(t * Math.PI * 5) > 0) {
    const caretX = left + ctx.measureText(shown).width + size * 0.08
    ctx.fillRect(caretX, baseline - size * 0.86, Math.max(1.4 / zoom, size * 0.055), size * 0.86)
  }
  ctx.restore()
}

/**
 * Before finishes just as the logo arrives. After starts once the logo has
 * landed and the pointer has left.
 */
function typeWindow(when: IntroWhen, beats: Beats): { ready: number; done: number; align: 'start' | 'end' } {
  if (when === 'after') return { ready: beats.cursor, done: 6.35, align: 'start' }
  return { ready: T_CLOSE + 0.28, done: T_ENTER - 0.12, align: 'start' }
}

/** Short lines keep a steady pace. Long lines use the whole window. */
function typedCaption(text: string, t: number, timing: { ready: number; done: number; align: 'start' | 'end' }): string {
  if (!text || t < timing.ready) return ''
  if (t >= timing.done) return text
  const duration = Math.min(timing.done - timing.ready, text.length * 0.06)
  const start = timing.align === 'end' ? timing.done - duration : timing.ready
  if (t < start) return ''
  if (t >= start + duration) return text
  const count = Math.ceil(((t - start) / duration) * text.length)
  return text.slice(0, count)
}

function labelOpacity(t: number): number {
  if (t >= T_LOGO_GONE) return 0
  if (t <= T_ZOOM_OUT) return 1
  return 1 - easeInOutCubic((t - T_ZOOM_OUT) / (T_LOGO_GONE - T_ZOOM_OUT))
}

function frameOrigin(col: number, row: number, box: FrameBox): Pt {
  return {
    x: col * box.pitchX - box.frameW / 2,
    y: row * box.pitchY - box.frameH / 2,
  }
}

/** One permutation of the wall marks. The same seed always lands in the same frames. */
function shuffledMarks(source: Mark[], seed: number): Mark[] {
  const order = source.map((_, index) => index)
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    const swap = order[i]
    order[i] = order[j]
    order[j] = swap
  }
  return order.map((index) => source[index])
}

function drawCustomer(
  ctx: CanvasRenderingContext2D,
  logo: PreparedLogo,
  at: Pt,
  fitted: { w: number; h: number },
  W: number,
  H: number,
  zoom: number,
  t: number,
  opacity: number,
  beats: Beats,
) {
  const scale = carryScale(t, beats)
  const tilt = tiltRadians(t, beats)
  const screen = worldToScreen(at, W, H, zoom)

  ctx.save()
  ctx.globalAlpha = opacity
  ctx.translate(screen.x, screen.y)
  ctx.rotate(tilt)
  ctx.scale(scale, scale)
  const w = fitted.w * zoom
  const h = fitted.h * zoom
  ctx.drawImage(logo.image, -w / 2, -h / 2, w, h)
  ctx.restore()
}

function drawCarriedCursor(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  zoom: number,
  travel: { start: Pt; ctrl: Pt; end: Pt },
  t: number,
  beats: Beats,
) {
  const held = t <= beats.drop ? quad(travel.start, travel.ctrl, travel.end, flightU(t, beats)) : travel.end
  const at = t <= beats.drop ? held : drift(travel.end, cursorExit(W, H, zoom), (t - beats.drop) / (beats.cursor - beats.drop))
  const screen = worldToScreen(at, W, H, zoom)
  const size = Math.min(W, H) * 0.058

  ctx.save()
  ctx.translate(screen.x, screen.y)
  ctx.scale(size / MOVE_BOX, size / MOVE_BOX)
  ctx.translate(-MOVE_HOT, -MOVE_HOT)
  ctx.fillStyle = '#ffffff'
  ctx.fill(MOVE_CURSOR_EDGE)
  ctx.fillStyle = '#000000'
  for (const path of MOVE_CURSOR) ctx.fill(path)
  ctx.restore()
}

function cursorExit(W: number, H: number, zoom: number): Pt {
  const short = Math.min(W, H)
  const size = short * 0.046
  return {
    x: (W / 2 + size) / zoom,
    y: (-H / 2 - size * 1.15) / zoom,
  }
}

function drift(from: Pt, to: Pt, u: number): Pt {
  const t = easeInOutCubic(u)
  return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) }
}

/** Settled size. `logoScale` 0.4 matches the other marks; the size control scales the area. */
function fitCustomer(logo: PreparedLogo, logoScale: number, box: FrameBox): { w: number; h: number } {
  const area = LOGO_AREA * (clampRange(logoScale, 0.2, 0.6) / 0.4) ** 2
  return fitByArea(logo.width, logo.height, box, area)
}

function fitByArea(w: number, h: number, box: FrameBox, areaFrac: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: 0, h: 0 }
  const scale = Math.sqrt((box.frameW * box.frameH * areaFrac) / (w * h))
  return clampToFrame(w * scale, h * scale, box, 0.7, 0.5)
}

function clampToFrame(w: number, h: number, box: FrameBox, maxW: number, maxH: number): { w: number; h: number } {
  const k = Math.min(1, (box.frameW * maxW) / w, (box.frameH * maxH) / h)
  return { w: w * k, h: h * k }
}

/** 1.04 while carried, then a small dip past 1 as it lands, at rest by T_SETTLED. */
function carryScale(t: number, beats: Beats): number {
  if (t < beats.enter || t >= beats.settled) return 1
  if (t < beats.drop) return 1.04
  return lerp(1.04, 1, easeOutBack((t - beats.drop) / (beats.settled - beats.drop), 6))
}

function tiltRadians(t: number, beats: Beats): number {
  const deg = t < beats.enter || t >= beats.settled ? 0 : t < beats.drop ? 3 : 3 * (1 - easeOutCubic((t - beats.drop) / (beats.settled - beats.drop)))
  return (deg * Math.PI) / 180
}

function worldToScreen(pt: Pt, W: number, H: number, zoom: number): Pt {
  return { x: W / 2 + pt.x * zoom, y: H / 2 + pt.y * zoom }
}

function quad(a: Pt, b: Pt, c: Pt, t: number): Pt {
  const u = 1 - t
  return {
    x: u * u * a.x + 2 * u * t * b.x + t * t * c.x,
    y: u * u * a.y + 2 * u * t * b.y + t * t * c.y,
  }
}

function easeInOutSine(t: number): number {
  const x = clamp01(t)
  return (1 - Math.cos(Math.PI * x)) / 2
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
}

function easeOutCubic(t: number): number {
  const x = clamp01(t)
  return 1 - (1 - x) ** 3
}

/** Ease-out with a controllable overshoot. Ends at 1 with zero velocity. */
function easeOutBack(t: number, c1: number): number {
  const x = clamp01(t)
  const c3 = c1 + 1
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function clampRange(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}
