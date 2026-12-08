export interface Pt {
  x: number
  y: number
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DY = [0, 1, 1, 1, 0, -1, -1, -1]

/**
 * Outline of the opaque pixels, in source-image coordinates.
 * Contours run left to right so a pen can trace the mark in reading order.
 * `minPerimeter` drops specks (source pixels).
 */
export function traceAlpha(source: HTMLCanvasElement, maxSize: number, minPerimeter: number): Pt[][] {
  const sw = source.width
  const sh = source.height
  if (!sw || !sh) return []

  const scale = Math.min(1, maxSize / Math.max(sw, sh))
  const w = Math.max(1, Math.round(sw * scale))
  const h = Math.max(1, Math.round(sh * scale))
  const scratch = document.createElement('canvas')
  scratch.width = w
  scratch.height = h
  const sctx = scratch.getContext('2d', { willReadFrequently: true })
  if (!sctx) return []
  sctx.drawImage(source, 0, 0, w, h)
  const data = sctx.getImageData(0, 0, w, h).data
  const bin = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) bin[i] = data[i * 4 + 3] > 48 ? 1 : 0

  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && bin[y * w + x] === 1
  const visited = new Uint8Array(w * h)
  const raw: Pt[][] = []

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!on(x, y) || visited[y * w + x] || on(x - 1, y)) continue
      const pts: Pt[] = []
      let cx = x
      let cy = y
      let dir = 4
      let steps = 0
      const maxSteps = w * h
      do {
        visited[cy * w + cx] = 1
        pts.push({ x: cx, y: cy })
        let found = false
        for (let k = 0; k < 8; k++) {
          const nd = (dir + k) % 8
          const nx = cx + DX[nd]
          const ny = cy + DY[nd]
          if (on(nx, ny)) {
            cx = nx
            cy = ny
            dir = (nd + 5) % 8
            found = true
            break
          }
        }
        if (!found) break
        steps++
      } while ((cx !== x || cy !== y) && steps < maxSteps)

      if (pts.length > 6) {
        pts.push({ x, y })
        raw.push(decimate(pts, 420))
      }
    }
  }

  const sx = sw / w
  const sy = sh / h
  const minGrid = minPerimeter / Math.max(sx, sy)
  const contours: Pt[][] = []
  for (const pts of raw) {
    if (polylineLength(pts) < minGrid) continue
    const simple = smoothClosed(simplify(pts, 0.65))
    if (simple.length < 4) continue
    contours.push(simple.map((p) => ({ x: (p.x + 0.5) * sx, y: (p.y + 0.5) * sy })))
  }

  contours.sort((a, b) => {
    const ax = a.reduce((m, p) => Math.min(m, p.x), Infinity)
    const bx = b.reduce((m, p) => Math.min(m, p.x), Infinity)
    const dx = ax - bx
    if (Math.abs(dx) > sw * 0.012) return dx
    return polylineLength(b) - polylineLength(a)
  })
  return contours
}

export function polylineLength(pts: Pt[]): number {
  let n = 0
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  return n
}

export function cumulativeLengths(pts: Pt[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  }
  return cum
}

export function pointAlong(pts: Pt[], cum: number[], dist: number): Pt {
  if (pts.length === 0) return { x: 0, y: 0 }
  if (pts.length === 1 || dist <= 0) return pts[0]
  const total = cum[cum.length - 1] ?? 0
  if (dist >= total) return pts[pts.length - 1]
  let i = 1
  while (i < cum.length - 1 && cum[i] < dist) i++
  const span = cum[i] - cum[i - 1]
  const t = span === 0 ? 0 : (dist - cum[i - 1]) / span
  return {
    x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
    y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
  }
}

export function strokeUntil(ctx: CanvasRenderingContext2D, pts: Pt[], cum: number[], dist: number) {
  if (pts.length < 2 || dist <= 0) return
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  const total = cum[cum.length - 1] ?? 0
  if (dist >= total) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  } else {
    let i = 1
    for (; i < pts.length && cum[i] < dist; i++) ctx.lineTo(pts[i].x, pts[i].y)
    const p = pointAlong(pts, cum, dist)
    ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()
}

function decimate(pts: Pt[], max: number): Pt[] {
  if (pts.length <= max) return pts
  const step = (pts.length - 1) / (max - 1)
  const out: Pt[] = []
  for (let i = 0; i < max; i++) out.push(pts[Math.round(i * step)])
  return out
}

function simplify(pts: Pt[], epsilon: number): Pt[] {
  if (pts.length < 3) return pts.slice()
  let max = 0
  let index = 0
  const a = pts[0]
  const b = pts[pts.length - 1]
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], a, b)
    if (d > max) {
      max = d
      index = i
    }
  }
  if (max <= epsilon) return [a, b]
  return [...simplify(pts.slice(0, index + 1), epsilon).slice(0, -1), ...simplify(pts.slice(index), epsilon)]
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function smoothClosed(pts: Pt[]): Pt[] {
  const open = pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y ? pts.slice(0, -1) : pts
  if (open.length < 4) return pts
  const out: Pt[] = []
  for (let i = 0; i < open.length; i++) {
    const a = open[i]
    const b = open[(i + 1) % open.length]
    out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
    out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
  }
  out.push(out[0])
  return out
}
