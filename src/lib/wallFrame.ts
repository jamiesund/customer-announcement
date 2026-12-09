import { paintBackdrop } from './backdrop'
import { logoOnDark, prepareLogo, whiteInk, type PreparedLogo } from './logo'
import { drawTldrawToolbar } from './penToolbar'
import { themes, tokens, type ThemeColors } from './tokens'
import { LOOP_SECONDS, PEN_CAPTION_LIMIT, wallMotionOf, wallSeedOf, type IntroWhen, type Settings, type WallMotion } from './types'

const SELECT_BORDER = tokens.color.primary
const UI_FONT = tokens.font.ui

let paint: ThemeColors = themes.light

/** Frame height as a fraction of the short side. Width is 16:9. */
const FRAME_H = 1 / 3.2
/** Even gutter around every frame, as a fraction of the short side. */
const GAP = 1 / 11
/** 5×5 wall: the centre frame plus 24 logos, one each. */
const GRID = 2
/** Share of the frames above and below that stays on screen in Horizontal. */
const ROW_NEIGHBOR = 0.42
/**
 * Five columns by five rows is 24 logos plus one blank card, one logo each.
 * The camera travels that one block per loop. A second block would bring a
 * second empty card, and there is no 25th logo to fill it without a repeat.
 */
const ROW_PATTERN = 5
const ROW_SPAN = ROW_PATTERN
/** Cruise before the strip eases to a stop on the blank card. */
const ROW_APPROACH = 1.25
/** How long the arrival and departure eases take. */
const ROW_EASE = 0.6
/**
 * Fully stopped and zoomed in on the blank card. The logo is drawn in during
 * the first part; the finished logo then sits for about two and a half seconds.
 */
const ROW_HOLD = 3.7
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
/** Cells on a side of the repeating diagonal tile. Only the travel diagonal is blank. */
const DIAG_SPAN = 5
/** Short cruise so the loop joins with the empty card already in view, still moving up-right. */
const DIAG_APPROACH = 0.35
const DIAG_EASE = 0.5
const DIAG_HOLD = 3.2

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
  /** Same mark, ink painted white, for the dark canvas. */
  white: HTMLCanvasElement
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
    return {
      image: prepared.image,
      white: whiteInk(prepared.image, prepared.width, prepared.height),
      width: prepared.width,
      height: prepared.height,
    }
  } catch {
    return null
  }
}

void loadMarks()

/**
 * Logo wall. Centre opens on the grid and zooms into the empty middle card.
 * Diagonal keeps travelling from the bottom-left toward the top-right through
 * a repeating tile, eases to a stop on the blank card, and zooms in. The logo
 * stays on that card. The view then continues, so the loop joins on the next
 * empty card already moving the same way. Horizontal does the same along a row,
 * with the opening coming back in from the right. The intro sits on the empty card.
 *
 *   0.00–0.45  Centre holds the wide wall. Diagonal and Horizontal are already moving
 *   0.45–1.72  Centre eases onto the empty card
 *   1.94–3.34  Centre: the logo is dragged in slowly
 *   6.80–8.00  Centre zooms back out. The logo scales with the camera and drops once the wide shot has landed.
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
  theme: ThemeColors,
) {
  paint = theme
  const p = ((phase % 1) + 1) % 1
  const t = p * LOOP_SECONDS
  const motion = wallMotionOf(settings.wallMotion)
  const box = frameBox(W, H)
  const camera = cameraAt(t, box, motion, W, H)

  ctx.save()
  paintBackdrop(ctx, W, H, paint)
  ctx.imageSmoothingQuality = 'high'

  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.scale(camera.zoom, camera.zoom)
  ctx.translate(-camera.panX, -camera.panY)

  const beats =
    motion === 'centre'
      ? centreBeats()
      : motion === 'diagonal'
        ? holdBeats(DIAG_APPROACH, DIAG_EASE)
        : motion === 'horizontal'
          ? holdBeats()
          : beatsFor('before')
  const carried = logo && logo.width > 0 && logo.height > 0 ? fitCustomer(logo, settings.logoScale, box) : null
  const travel =
    carried && carried.w > 0
      ? flightPath(W, camera.zoom, box.frameH, carried.w, motion === 'horizontal' ? camera.panX : 0)
      : null
  const at = travel ? logoPoint(t, travel, beats) : null
  const targeted = at && carried ? frameIsTargeted(t, at, carried, box, beats) : false
  if (motion === 'horizontal') {
    drawHorizontalStrip(ctx, W, box, camera, wallSeedOf(settings.wallSeed), targeted, settings.captionText)
  } else if (motion === 'diagonal') {
    drawDiagonalField(ctx, W, H, box, camera, wallSeedOf(settings.wallSeed), targeted, settings.captionText)
  } else {
    drawCards(ctx, W, H, box, camera.zoom, targeted)
    drawWallMarks(ctx, box, wallMarkOpacity(t, motion), wallSeedOf(settings.wallSeed))
    drawCustomerLabel(ctx, W, box, settings.captionText)
  }

  ctx.restore()

  drawTldrawToolbar(ctx, W, H, 'select', 0, 'rectangle', paint)

  if (logo && carried && travel && carried.w > 0) {
    const opacity = customerOpacity(t, beats, motion)
    if (at && opacity > 0.001) drawCustomer(ctx, logo, at, carried, W, H, camera, t, opacity, beats)
    const pointer = cursorPoint(t, travel, beats, W, H, camera.zoom, motion === 'horizontal' ? camera.panX : 0)
    if (pointer) drawCursor(ctx, W, H, camera, pointer)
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

interface Camera {
  zoom: number
  panX: number
  panY: number
}

/**
 * Centre zooms into the grid. Diagonal travels toward the top-right and
 * Horizontal travels right. Both stop and zoom in on the blank card, then
 * continue, so the loop is still moving when it joins.
 */
function cameraAt(t: number, box: FrameBox, motion: WallMotion, W: number, H: number): Camera {
  if (motion === 'centre') return { zoom: zoomAt(t, box.zoomIn, box.zoomOut), panX: 0, panY: 0 }
  const track = motion === 'diagonal' ? rowTrack(t, DIAG_APPROACH, DIAG_EASE, DIAG_HOLD) : rowTrack(t)
  if (motion === 'horizontal') {
    return {
      zoom: lerp(rowZoom(box, W, H), box.zoomIn, track.focus),
      panX: track.shift * ROW_SPAN * box.pitchX,
      panY: 0,
    }
  }
  return {
    zoom: lerp(diagZoom(box, W, H), box.zoomIn, track.focus),
    panX: track.shift * DIAG_SPAN * box.pitchX,
    panY: -track.shift * DIAG_SPAN * box.pitchY,
  }
}

/**
 * Tightest Horizontal zoom. The frames above and below still occupy the view,
 * and the blank card still fits across the width.
 */
function rowLandedZoom(box: FrameBox, W: number, H: number): number {
  const neighbor = box.pitchY - box.frameH / 2 + ROW_NEIGHBOR * box.frameH
  const fitHeight = H / (2 * neighbor)
  const fitWidth = (0.92 * W) / box.frameW
  const fitLabel = H / (2 * (box.frameH / 2 + box.gapY * 0.45))
  return Math.min(fitHeight, fitWidth, fitLabel)
}

/** Wide enough to read the row and keep the frames above and below in view. */
function rowZoom(box: FrameBox, W: number, H: number): number {
  return Math.min(rowLandedZoom(box, W, H), W / (box.pitchX * 2.5))
}

/**
 * Fraction of the strip travelled. `shift` is 0 while the blank card is held
 * in the centre. `focus` is 0 on the wide row and 1 on the close-up.
 * Speed matches at both ends of the loop.
 */
function rowTrack(
  t: number,
  pre = ROW_APPROACH,
  ease = ROW_EASE,
  hold = ROW_HOLD,
): { shift: number; focus: number } {
  const speed = 1 / (LOOP_SECONDS - hold - ease)
  const t1 = pre
  const t2 = t1 + ease
  const t3 = t2 + hold
  const t4 = t3 + ease
  const held = speed * (pre + ease / 2)

  if (t <= t1) return { shift: speed * t - held, focus: 0 }
  if (t <= t2) {
    const span = (t - t1) / ease
    const covered = speed * ease * (span - (span * span) / 2)
    return { shift: speed * pre + covered - held, focus: easeInOutSine(span) }
  }
  if (t <= t3) return { shift: 0, focus: 1 }
  if (t <= t4) {
    const span = (t - t3) / ease
    const covered = speed * ease * ((span * span) / 2)
    return { shift: covered, focus: 1 - easeInOutSine(span) }
  }
  return { shift: speed * (ease / 2 + (t - t4)) , focus: 0 }
}

/** Drop once the blank card has stopped. The logo then stays on the card. */
function holdBeats(approach = ROW_APPROACH, ease = ROW_EASE): Beats {
  const enter = approach + ease + 0.14
  return {
    enter,
    drop: enter + (T_DROP - T_ENTER),
    settled: enter + (T_SETTLED - T_ENTER),
    cursor: enter + (T_CURSOR - T_ENTER),
  }
}

/** Wide enough to show a cluster of frames while the diagonal is moving. */
function diagZoom(box: FrameBox, W: number, H: number): number {
  const fit = Math.min(W / (box.pitchX * 2.35), H / (box.pitchY * 2.15))
  const tightest = box.zoomIn * 0.92
  const widest = box.zoomOut * 1.12
  return Math.min(tightest, Math.max(fit, widest))
}

function logoPoint(t: number, travel: { start: Pt; ctrl: Pt; end: Pt }, beats: Beats): Pt | null {
  if (t >= beats.enter && t < beats.drop) return quad(travel.start, travel.ctrl, travel.end, flightU(t, beats))
  if (t < beats.enter) return null
  return travel.end
}

interface Beats {
  enter: number
  drop: number
  settled: number
  cursor: number
}

/** Centre starts the drag soon after the zoom lands, and takes longer to set the logo down. */
function centreBeats(): Beats {
  const enter = T_CLOSE + 0.22
  const flight = 1.4
  const settle = 0.32
  return {
    enter,
    drop: enter + flight,
    settled: enter + flight + settle,
    cursor: enter + flight + settle + 0.48,
  }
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

/**
 * Fades in across the drag and is solid the moment it lands. The rise is
 * delayed so the logo is still light while it is coming into frame.
 * Centre drops out once the wide shot has landed.
 */
function customerOpacity(t: number, beats: Beats, motion: WallMotion): number {
  if (t < beats.enter) return 0
  if (t < beats.drop) {
    const span = (t - beats.enter) / (beats.drop - beats.enter)
    const delayed = clamp01((span - 0.4) / 0.6)
    return delayed * delayed
  }
  if (motion === 'diagonal' || motion === 'horizontal') return 1
  return departOpacity(t)
}

/** 0 when the pull-back starts, 1 when the wide shot has landed. Same ease as the camera. */
function zoomOutProgress(t: number): number {
  if (t <= T_ZOOM_OUT) return 0
  if (t >= 8) return 1
  return easeInOutSine((t - T_ZOOM_OUT) / (8 - T_ZOOM_OUT))
}

/**
 * Visible for the whole pull-back. Gone once the wide shot has landed.
 * 0.99 is the resting zoom: the last frames are already the full wall, and
 * t = 8 has to match t = 0, which has no customer logo.
 */
function departOpacity(t: number): number {
  return zoomOutProgress(t) >= 0.99 ? 0 : 1
}

function flightU(t: number, beats: Beats): number {
  return easeInOutCubic((t - beats.enter) / (beats.drop - beats.enter))
}

function flightPath(W: number, zoom: number, frameH: number, logoW: number, panX = 0) {
  const carriedW = logoW * 1.04
  const start = { x: panX + W / (2 * zoom) + carriedW / 2, y: frameH * 0.12 }
  const end = { x: 0, y: 0 }
  const ctrl = { x: panX + (start.x - panX) * 0.46, y: -frameH * 0.28 }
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

  ctx.fillStyle = paint.card
  ctx.strokeStyle = paint.cardBorder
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
function frameIsTargeted(
  t: number,
  at: Pt,
  fitted: { w: number; h: number },
  box: FrameBox,
  beats: Beats,
): boolean {
  if (t < beats.enter || t >= beats.drop) return false
  const scale = poseScale(t, beats)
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
function wallMarkOpacity(t: number, motion: WallMotion): number {
  if (motion === 'horizontal' || motion === 'diagonal') return 1
  const downEnd = T_ZOOM_IN + 0.7
  const upStart = T_ZOOM_OUT + 0.2
  if (t <= T_ZOOM_IN) return 1
  if (t < downEnd) return lerp(1, 0.5, easeInOutCubic((t - T_ZOOM_IN) / (downEnd - T_ZOOM_IN)))
  if (t <= upStart) return 0.5
  const up = easeInOutCubic((t - upStart) / (8 - upStart))
  if (up > 0.999) return 1
  return lerp(0.5, 1, up)
}

/** Repeating strip. The camera moves one period per loop, so the join is the same picture still moving right. */
function drawHorizontalStrip(
  ctx: CanvasRenderingContext2D,
  W: number,
  box: FrameBox,
  camera: Camera,
  seed: number,
  targeted: boolean,
  caption: string,
) {
  const loaded = marks
  const placed = loaded && loaded.length > 0 ? shuffledMarks(loaded, seed) : []
  const half = W / (2 * camera.zoom) + box.pitchX
  const col0 = Math.floor((camera.panX - half) / box.pitchX) - 1
  const col1 = Math.ceil((camera.panX + half) / box.pitchX) + 1
  const border = Math.max(W / 640, 1 / camera.zoom)

  ctx.fillStyle = paint.card
  ctx.strokeStyle = paint.cardBorder
  ctx.lineWidth = border
  for (let row = -GRID; row <= GRID; row++) {
    for (let col = col0; col <= col1; col++) {
      const { x, y } = frameOrigin(col, row, box)
      ctx.fillRect(x, y, box.frameW, box.frameH)
      ctx.strokeRect(x, y, box.frameW, box.frameH)
    }
  }

  if (placed.length > 0) {
    for (let row = -GRID; row <= GRID; row++) {
      for (let col = col0; col <= col1; col++) {
        const wrapped = mod(col, ROW_PATTERN)
        if (wrapped === 0 && row === 0) continue
        const index = rowMarkIndex(wrapped, row)
        const mark = placed[index]
        if (!mark || index >= placed.length) continue
        const fitted = fitByArea(mark.width, mark.height, box, LOGO_AREA)
        if (fitted.w <= 0) continue
        const { x, y } = frameOrigin(col, row, box)
        ctx.drawImage(markSource(mark), x + (box.frameW - fitted.w) / 2, y + (box.frameH - fitted.h) / 2, fitted.w, fitted.h)
      }
    }
  }

  for (let col = col0; col <= col1; col++) {
    if (mod(col, ROW_PATTERN) !== 0) continue
    drawCustomerLabel(ctx, W, box, caption, col)
  }

  if (!targeted) return
  const { x, y } = frameOrigin(0, 0, box)
  ctx.strokeStyle = SELECT_BORDER
  ctx.lineWidth = Math.max(border, 2.25 / camera.zoom)
  ctx.strokeRect(x, y, box.frameW, box.frameH)
}

/** The empty card sits on the travel diagonal. Other tile corners get a logo. */
function pathBlank(col: number, row: number): boolean {
  return mod(col, DIAG_SPAN) === 0 && row === -col
}

/** Share of the logo rectangle that sits inside the frame. A thin sliver still looks like an empty card. */
function logoShown(
  x: number,
  y: number,
  w: number,
  h: number,
  camera: Camera,
  W: number,
  H: number,
): number {
  const left = camera.panX - W / (2 * camera.zoom)
  const right = camera.panX + W / (2 * camera.zoom)
  const top = camera.panY - H / (2 * camera.zoom)
  const bottom = camera.panY + H / (2 * camera.zoom)
  const overlapW = Math.min(x + w, right) - Math.max(x, left)
  const overlapH = Math.min(y + h, bottom) - Math.max(y, top)
  if (overlapW <= 0 || overlapH <= 0 || w <= 0 || h <= 0) return 0
  return (overlapW * overlapH) / (w * h)
}

/** Repeating tile. The camera moves one diagonal period per loop, so the join is the next empty card still moving up-right. */
function drawDiagonalField(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  box: FrameBox,
  camera: Camera,
  seed: number,
  targeted: boolean,
  caption: string,
) {
  const loaded = marks
  const placed = loaded && loaded.length > 0 ? shuffledMarks(loaded, seed) : []
  const halfW = W / (2 * camera.zoom) + box.pitchX
  const halfH = H / (2 * camera.zoom) + box.pitchY
  const col0 = Math.floor((camera.panX - halfW) / box.pitchX) - 1
  const col1 = Math.ceil((camera.panX + halfW) / box.pitchX) + 1
  const row0 = Math.floor((camera.panY - halfH) / box.pitchY) - 1
  const row1 = Math.ceil((camera.panY + halfH) / box.pitchY) + 1
  const border = Math.max(Math.min(W, H) / 640, 1 / camera.zoom)

  ctx.fillStyle = paint.card
  ctx.strokeStyle = paint.cardBorder
  ctx.lineWidth = border
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      const blank = pathBlank(col, row)
      const { x, y } = frameOrigin(col, row, box)
      // A card with its logo off-screen reads as a second empty board. Draw it
      // only when the logo itself is in frame. The landing card is the exception.
      let fitted: { w: number; h: number } | null = null
      let mark: Mark | null = null
      if (!blank && placed.length > 0) {
        const wrappedCol = mod(col, DIAG_SPAN)
        const wrappedRow = mod(row, DIAG_SPAN)
        const index =
          wrappedCol === 0 && wrappedRow === 0 ? 0 : diagMarkIndex(wrappedCol, wrappedRow)
        const candidate = placed[index]
        if (candidate && index < placed.length) {
          const next = fitByArea(candidate.width, candidate.height, box, LOGO_AREA)
          if (next.w > 0) {
            mark = candidate
            fitted = next
          }
        }
      }
      const logoVisible =
        fitted !== null &&
        logoShown(
          x + (box.frameW - fitted.w) / 2,
          y + (box.frameH - fitted.h) / 2,
          fitted.w,
          fitted.h,
          camera,
          W,
          H,
        ) > 0.45
      if (!blank && !logoVisible) continue
      ctx.fillRect(x, y, box.frameW, box.frameH)
      ctx.strokeRect(x, y, box.frameW, box.frameH)
      if (mark && fitted) {
        ctx.drawImage(markSource(mark), x + (box.frameW - fitted.w) / 2, y + (box.frameH - fitted.h) / 2, fitted.w, fitted.h)
      }
    }
  }

  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      if (!pathBlank(col, row)) continue
      drawCustomerLabel(ctx, W, box, caption, col, row)
    }
  }

  if (!targeted) return
  const { x, y } = frameOrigin(0, 0, box)
  ctx.strokeStyle = SELECT_BORDER
  ctx.lineWidth = Math.max(border, 2.25 / camera.zoom)
  ctx.strokeRect(x, y, box.frameW, box.frameH)
}

function diagMarkIndex(col: number, row: number): number {
  let index = 0
  for (let r = 0; r < DIAG_SPAN; r++) {
    for (let c = 0; c < DIAG_SPAN; c++) {
      if (c === 0 && r === 0) continue
      if (c === col && r === row) return index
      index++
    }
  }
  return 0
}

function mod(value: number, span: number): number {
  return ((value % span) + span) % span
}

function rowMarkIndex(col: number, row: number): number {
  let index = 0
  for (let r = -GRID; r <= GRID; r++) {
    for (let c = 0; c < ROW_PATTERN; c++) {
      if (c === 0 && r === 0) continue
      if (c === col && r === row) return index
      index++
    }
  }
  return 0
}

function markSource(mark: Mark): CanvasImageSource {
  return paint.background === themes.dark.background ? mark.white : mark.image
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
    ctx.drawImage(markSource(mark), x + (box.frameW - fitted.w) / 2, y + (box.frameH - fitted.h) / 2, fitted.w, fitted.h)
  }
  ctx.restore()
}

/** The intro belongs to the empty centre card, so it only shows when that card is in view. */
function drawCustomerLabel(ctx: CanvasRenderingContext2D, W: number, box: FrameBox, caption: string, col = 0, row = 0) {
  const text = caption.trim().slice(0, PEN_CAPTION_LIMIT)
  if (!text) return
  const { x, y } = frameOrigin(col, row, box)
  let size = Math.min(box.gapY * 0.21, box.frameH * 0.08)
  ctx.save()
  ctx.fillStyle = paint.label
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.font = `${tokens.font.weight} ${size}px ${UI_FONT}`
  const fullWidth = ctx.measureText(text).width
  if (fullWidth > box.frameW && fullWidth > 0) {
    size *= box.frameW / fullWidth
    ctx.font = `${tokens.font.weight} ${size}px ${UI_FONT}`
  }
  // On a tall close-up the centre frame is wider than the screen. Keep that label inside the view.
  const visibleLeft = -W / (2 * box.zoomIn) + box.gapX * 0.12
  const left = col === 0 && row === 0 ? Math.max(x, visibleLeft) : x
  ctx.fillText(text, left, y - box.gapY * 0.06)
  ctx.restore()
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
  camera: Camera,
  t: number,
  opacity: number,
  beats: Beats,
) {
  const scale = poseScale(t, beats)
  const tilt = poseTilt(t, beats)
  const screen = worldToScreen(at, W, H, camera)

  ctx.save()
  ctx.globalAlpha = opacity
  ctx.translate(screen.x, screen.y)
  ctx.rotate(tilt)
  ctx.scale(scale, scale)
  const w = fitted.w * camera.zoom
  const h = fitted.h * camera.zoom
  ctx.drawImage(logoOnDark(logo, paint), -w / 2, -h / 2, w, h)
  ctx.restore()
}

function cursorPoint(
  t: number,
  travel: { start: Pt; ctrl: Pt; end: Pt },
  beats: Beats,
  W: number,
  H: number,
  zoom: number,
  panX = 0,
): Pt | null {
  if (t < beats.enter || t >= beats.cursor) return null
  const held = t <= beats.drop ? quad(travel.start, travel.ctrl, travel.end, flightU(t, beats)) : travel.end
  if (t <= beats.drop) return held
  return drift(travel.end, cursorExit(W, H, zoom, panX), (t - beats.drop) / (beats.cursor - beats.drop))
}

function drawCursor(ctx: CanvasRenderingContext2D, W: number, H: number, camera: Camera, at: Pt) {
  const screen = worldToScreen(at, W, H, camera)
  const size = Math.min(W, H) * 0.058

  ctx.save()
  ctx.translate(screen.x, screen.y)
  ctx.scale(size / MOVE_BOX, size / MOVE_BOX)
  ctx.translate(-MOVE_HOT, -MOVE_HOT)
  ctx.fillStyle = paint.cursorEdge
  ctx.fill(MOVE_CURSOR_EDGE)
  ctx.fillStyle = paint.cursorInk
  for (const path of MOVE_CURSOR) ctx.fill(path)
  ctx.restore()
}

function cursorExit(W: number, H: number, zoom: number, panX = 0): Pt {
  const short = Math.min(W, H)
  const size = short * 0.046
  return {
    x: panX + (W / 2 + size) / zoom,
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

function poseScale(t: number, beats: Beats): number {
  return carryScale(t, beats)
}

function poseTilt(t: number, beats: Beats): number {
  return tiltRadians(t, beats)
}

function worldToScreen(pt: Pt, W: number, H: number, camera: Camera): Pt {
  return {
    x: W / 2 + (pt.x - camera.panX) * camera.zoom,
    y: H / 2 + (pt.y - camera.panY) * camera.zoom,
  }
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
