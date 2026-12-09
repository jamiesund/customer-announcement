import { getStroke } from 'perfect-freehand'
import type { Pt } from './penTrace'
import { tokens } from './tokens'

/**
 * The draw tool's freehand settings: a filled stroke with simulated pressure,
 * not a centreline. These match the options tldraw passes to perfect-freehand
 * when the pointer has no pressure of its own.
 */
const FREEHAND = {
  thinning: 0.62,
  streamline: 0.62,
  smoothing: 0.62,
  simulatePressure: true,
  easing: (t: number) => Math.sin((t * Math.PI) / 2),
}

/** tldraw's black shape ink. */
export const PEN_INK = tokens.shape.black

export function drawFreehand(ctx: CanvasRenderingContext2D, points: Pt[], size: number, complete: boolean) {
  const sampled = pace(points, size)
  if (sampled.length < 2) return
  const outline = getStroke(
    sampled.map((p) => [p.x, p.y]),
    { ...FREEHAND, size, last: complete },
  )
  if (outline.length < 3) return
  ctx.beginPath()
  const [sx, sy] = outline[0]
  ctx.moveTo(sx, sy)
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i]
    const [x1, y1] = outline[(i + 1) % outline.length]
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
  }
  ctx.closePath()
  ctx.fill()
}

/**
 * The draw tool fakes pressure from how far apart the samples are. Corners are
 * sampled tightly, so the stroke swells there; straight runs are sampled far
 * apart, so they go thin.
 */
function pace(points: Pt[], size: number): Pt[] {
  if (points.length < 2) return points
  const out: Pt[] = [points[0]]
  let acc = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const c = points[Math.min(points.length - 1, i + 1)]
    const v1x = b.x - a.x
    const v1y = b.y - a.y
    const v2x = c.x - b.x
    const v2y = c.y - b.y
    const l1 = Math.hypot(v1x, v1y) || 1
    const l2 = Math.hypot(v2x, v2y) || 1
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)))
    const turn = (1 - dot) / 2
    const spacing = Math.max(1.25, size * (1.55 - turn * 1.35))
    let remain = l1
    let sx = a.x
    let sy = a.y
    while (acc + remain >= spacing && remain > 0.001) {
      const need = spacing - acc
      const t = need / remain
      sx += (b.x - sx) * t
      sy += (b.y - sy) * t
      out.push({ x: sx, y: sy })
      remain -= need
      acc = 0
    }
    acc += remain
  }
  const end = points[points.length - 1]
  const tail = out[out.length - 1]
  if (Math.hypot(tail.x - end.x, tail.y - end.y) > 0.75) out.push(end)
  return out
}
