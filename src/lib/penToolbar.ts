import { scaled, shadowLayers, themes, tokens, type ThemeColors } from './tokens'

/** tldraw's toolbar, traced from the SDK icons (30×30 viewBox, 2px stroke). */

export type PenTool = 'select' | 'pen' | 'text' | 'arrow' | 'heart' | 'star'

export interface ToolbarBox {
  top: number
  button: number
  /** Frame pixels per toolbar design pixel. The cross cursor uses the same scale. */
  scale: number
}

const BLUE = tokens.color.primary
const ON_BLUE = tokens.color.onPrimary

/** Design size of the bar. Everything else scales from this. */
const BAR_H = tokens.space.tool
/** Matches the selected button's vertical inset, (bar − button) / 2. */
const PAD = tokens.space[2]
const SLOT = tokens.space.control
const MORE_SLOT = tokens.space.control
const BUTTON = tokens.space.control
const ICON_SIZE = tokens.space[5]
const MORE_ICON_SIZE = tokens.font.size.md
const BAR_RADIUS = tokens.radius[4]
const BUTTON_RADIUS = tokens.radius.button

type Part = { d: string; draw: 'stroke' | 'fill'; cap?: CanvasLineCap; join?: CanvasLineJoin; evenodd?: boolean }

const TOOLS: { parts: Part[]; slot: number; icon: number }[] = [
  { slot: SLOT, icon: ICON_SIZE, parts: [{ d: 'm17.072 28.713 4.245-1.935-4.415-9.701 8.037-.355L7.123 1.287v23.55l5.525-5.826z', draw: 'stroke', join: 'round' }] },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      {
        d: 'M8.636 16.022c-.19-.723-.38-1.618-.78-2.95-.757-2.49-2.075-4.8-2.723-7.326-.425-1.81 1.12-3.643 3.046-2.969 2.949 1.036 3.868 6.109 4.283 8.678l.152.856c-.203-3.707-.469-6.126 0-9.172.463-2.89 4.888-2.825 5.254.038.189 2.079.19 4.154.19 6.242 0 .437 0 3.082.038 2.797.114-1.256.171-6.07.647-7.498 1.04-3.19 4.893-2.028 5.083.876.157 2.1-.062 4.29-.114 6.394 0 .076-.02.57.038.342.574-1.786.076-6.736 3.187-6.119 1.027.204 2.932 1.59 1.542 6.289-1.96 6.631-4.5 9.498-4.5 16.5h-14c0-5-6.61-8.82-8.5-12.598-.418-.799-.626-1.807-.36-2.53.438-1.123 1.254-1.713 2.568-1.58 2.142.206 3.008 2.032 4.949 3.73',
        draw: 'stroke',
        cap: 'round',
        join: 'round',
      },
    ],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      {
        d: 'm4.636 23.182 1.599-3.73a.5.5 0 0 1 .106-.157L22.636 3 27 7.364 10.705 23.659a.5.5 0 0 1-.157.106l-3.73 1.599m-2.182-2.182L3 27l3.818-1.636m-2.182-2.182 2.182 2.182',
        draw: 'stroke',
        cap: 'round',
        join: 'round',
      },
      { d: 'm3 27 1.714-4L7 25.286z', draw: 'fill' },
    ],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      {
        d: 'm6.736 13.66-3.43 3.43a2 2 0 0 0 0 2.828l5.304 5.304a5 5 0 0 0 7.071 0l1.308-1.308M6.736 13.66 17.854 2.543l10.253 10.253L16.99 23.914M6.736 13.66 16.99 23.914',
        draw: 'stroke',
        cap: 'round',
        join: 'round',
      },
    ],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [{ d: 'M24 18.467V6m0 0H11.533M24 6 7 23', draw: 'stroke', cap: 'round', join: 'round' }],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      {
        d: 'M11.509 24a1 1 0 1 0 0 2zm7 2a1 1 0 1 0 0-2zM7 5V4a1 1 0 0 0-1 1zm16 0h1a1 1 0 0 0-1-1zm-1 4a1 1 0 1 0 2 0zM6 9a1 1 0 0 0 2 0zm10 15.5v-19h-2v19zM11.509 26h7v-2h-7zM7 6h16V4H7zm17 3V5h-2v4zM8 9V5H6v4z',
        draw: 'fill',
      },
    ],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      { d: 'M17 27v-8a2 2 0 0 1 2-2h8', draw: 'stroke' },
      {
        d: 'm17.579 26.45 8.799-8.359a2 2 0 0 0 .622-1.45V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v20a2 2 0 0 0 2 2h11.201a2 2 0 0 0 1.378-.55Z',
        draw: 'stroke',
      },
    ],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      {
        d: 'M15 7.398a3.602 3.602 0 1 0 0 7.204 3.602 3.602 0 0 0 0-7.204M13.398 11a1.602 1.602 0 1 1 3.204 0 1.602 1.602 0 0 1-3.204 0',
        draw: 'fill',
        evenodd: true,
      },
      {
        d: 'M4.5 2h21A2.5 2.5 0 0 1 28 4.5v21a2.5 2.5 0 0 1-2.5 2.5h-21A2.5 2.5 0 0 1 2 25.5v-21A2.5 2.5 0 0 1 4.5 2M26 4.5v14.086l-3.293-3.293a1 1 0 0 0-1.414 0l-5.543 5.543-7.019-7.518a1 1 0 0 0-1.438-.025L4 16.586V4.5a.5.5 0 0 1 .5-.5h21a.5.5 0 0 1 .5.5m-22 21v-6.086l3.975-3.975 7.014 7.513L17.747 26H4.5a.5.5 0 0 1-.5-.5m21.5.5h-5.055l-3.34-3.69L22 17.414l4 4V25.5a.5.5 0 0 1-.5.5',
        draw: 'fill',
        evenodd: true,
      },
    ],
  },
  {
    slot: SLOT,
    icon: ICON_SIZE,
    parts: [
      {
        d: 'M15 2.823 3.346 16.987a1 1 0 0 0 .772 1.636H8.2v8.2h13.6v-8.2h4.082a1 1 0 0 0 .772-1.636z',
        draw: 'stroke',
        cap: 'round',
        join: 'round',
      },
    ],
  },
  {
    slot: MORE_SLOT,
    icon: MORE_ICON_SIZE,
    parts: [
      {
        d: 'M6.27 17.684a1 1 0 0 0 1.414.046L15 10.87l7.316 6.86a1 1 0 1 0 1.368-1.46l-8-7.5a1 1 0 0 0-1.368 0l-8 7.5a1 1 0 0 0-.046 1.414',
        draw: 'fill',
        evenodd: true,
      },
    ],
  },
]

const paths = TOOLS.map((tool) => tool.parts.map((part) => new Path2D(part.d)))

/** The geo tool shows the shape that is flying in. Same 30×30, 2px stroke icons. */
export const SHAPE_ICON_PATH = {
  arrow: 'M15 2.823 3.346 16.987a1 1 0 0 0 .772 1.636H8.2v8.2h13.6v-8.2h4.082a1 1 0 0 0 .772-1.636z',
  rectangle: 'M25 3a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  heart:
    'M2 10.118C2 .954 14.025.954 15 8.31c.975-7.355 13-7.355 13 1.81 0 7.835-9.75 10.85-13 16.88-3.25-6.03-13-9.044-13-16.882',
  star: 'm7.347 17.74-.81.587.81-.588-4.113-5.66 6.654-2.161a2 2 0 0 0 1-.727L15 3.531l4.112 5.66.809-.588-.81.588a2 2 0 0 0 1.001.727l6.654 2.161-4.113 5.66a2 2 0 0 0-.382 1.176v6.996l-6.653-2.162-.309.95.31-.95a2 2 0 0 0-1.237 0l.309.95-.31-.95-6.653 2.162v-6.996a2 2 0 0 0-.381-1.176Z',
} as const

const SHAPE_ICON: Record<keyof typeof SHAPE_ICON_PATH, Path2D> = {
  arrow: new Path2D(SHAPE_ICON_PATH.arrow),
  rectangle: new Path2D(SHAPE_ICON_PATH.rectangle),
  heart: new Path2D(SHAPE_ICON_PATH.heart),
  star: new Path2D(SHAPE_ICON_PATH.star),
}

export function toolbarBox(W: number, H: number): ToolbarBox {
  const m = metrics(W, H)
  return { top: m.actionY, button: m.button, scale: m.s }
}

export function drawTldrawToolbar(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  tool: PenTool,
  actionsAlpha: number,
  geo: keyof typeof SHAPE_ICON_PATH = 'arrow',
  theme: ThemeColors,
) {
  const m = metrics(W, H)
  const active = tool === 'select' ? 0 : tool === 'pen' ? 2 : tool === 'text' ? 5 : 8

  if (actionsAlpha > 0.01) {
    ctx.save()
    ctx.globalAlpha = actionsAlpha
    fillPanel(ctx, m.actionX, m.actionY, m.actionW, m.actionH, m.s * BAR_RADIUS, theme)
    for (let i = 0; i < ACTIONS.length; i++) {
      const cx = m.actionX + m.s * (PAD + tokens.space[2]) + i * m.actionSlot + m.actionSlot / 2
      const cy = m.actionY + m.actionH / 2
      drawAction(ctx, i, cx, cy, scaled(tokens.space[5], m.s), theme.text1)
    }
    ctx.restore()
  }

  fillPanel(ctx, m.barX, m.barY, m.barW, m.barH, m.s * BAR_RADIUS, theme)

  let x = m.barX + m.s * PAD
  for (let i = 0; i < TOOLS.length; i++) {
    const slot = m.s * TOOLS[i].slot
    if (i === active) {
      const button = m.s * BUTTON
      const bx = x + (slot - button) / 2
      const by = m.barY + (m.barH - button) / 2
      roundRect(ctx, bx, by, button, button, m.s * BUTTON_RADIUS)
      ctx.fillStyle = BLUE
      ctx.fill()
    }
    const color = i === active ? ON_BLUE : i === 0 ? theme.text0 : theme.text1
    drawParts(ctx, i, x + slot / 2, m.barY + m.barH / 2, m.s * TOOLS[i].icon, color, tool, geo)
    x += slot
  }
}

interface Metrics {
  s: number
  barX: number
  barY: number
  barW: number
  barH: number
  button: number
  actionX: number
  actionY: number
  actionW: number
  actionH: number
  actionSlot: number
}

function metrics(W: number, H: number): Metrics {
  const minSide = Math.min(W, H)
  const designW = PAD * 2 + SLOT * 9 + MORE_SLOT
  let barH = minSide * 0.092 * 0.75
  let s = barH / BAR_H
  const margin = minSide * 0.014
  if (designW * s > W - margin * 2) {
    s = (W - margin * 2) / designW
    barH = BAR_H * s
  }
  const barW = designW * s
  const barX = (W - barW) / 2
  const barY = H - margin - barH

  const actionH = scaled(tokens.space[8], s)
  const actionSlot = scaled(tokens.space[8], s)
  const actionW = actionSlot * ACTIONS.length + scaled(tokens.space[3], s)
  const actionX = barX + scaled(tokens.space[2], s)
  const actionY = barY - actionH - scaled(tokens.space[3], s)

  return { s, barX, barY, barW, barH, button: BUTTON * s, actionX, actionY, actionW, actionH, actionSlot }
}

const ACTIONS = [undo, redo, trash, copy, comment, kebab]

function drawParts(
  ctx: CanvasRenderingContext2D,
  index: number,
  cx: number,
  cy: number,
  size: number,
  color: string,
  tool: PenTool,
  geo: keyof typeof SHAPE_ICON_PATH,
) {
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(size / 30, size / 30)
  ctx.lineWidth = 2
  ctx.strokeStyle = color
  ctx.fillStyle = color
  const shape = tool === 'arrow' || tool === 'heart' || tool === 'star' ? tool : geo
  if (index === 8 && shape !== 'arrow') {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.stroke(SHAPE_ICON[shape])
    ctx.restore()
    return
  }
  TOOLS[index].parts.forEach((part, i) => {
    const path = paths[index][i]
    if (part.draw === 'fill') ctx.fill(path, part.evenodd ? 'evenodd' : 'nonzero')
    else {
      ctx.lineCap = part.cap ?? 'butt'
      ctx.lineJoin = part.join ?? 'miter'
      ctx.stroke(path)
    }
  })
  ctx.restore()
}

function fillPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, theme: ThemeColors) {
  const s = h / BAR_H
  const layers = shadowLayers(tokens.shadow[2])
  for (const layer of layers) {
    if (layer.inset) continue
    ctx.save()
    ctx.shadowColor = layer.color
    ctx.shadowOffsetX = scaled(layer.offsetX, s)
    ctx.shadowOffsetY = scaled(layer.offsetY, s)
    ctx.shadowBlur = scaled(layer.blur, s)
    roundRect(ctx, x, y, w, h, r)
    ctx.fillStyle = theme.panel
    ctx.fill()
    ctx.restore()
  }
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = theme.panel
  ctx.fill()
  const inset = layers.find((layer) => layer.inset)
  if (inset) {
    ctx.save()
    ctx.clip()
    // A clipped stroke shows half its width, so 2× the token spread is a 1px inset.
    ctx.lineWidth = scaled(inset.spread, s) * 2
    // Dark panels use the same white edge at 10% opacity. No token is a 10% white.
    ctx.strokeStyle = theme.panel === themes.dark.panel ? 'rgba(255, 255, 255, 0.1)' : inset.color
    ctx.stroke()
    ctx.restore()
  }
}

function drawAction(ctx: CanvasRenderingContext2D, index: number, cx: number, cy: number, size: number, color: string) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(size / 30, size / 30)
  ctx.translate(-15, -15)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ACTIONS[index](ctx)
  ctx.restore()
}

function undo(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(10, 11)
  ctx.lineTo(6.5, 14.2)
  ctx.lineTo(10, 17.4)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(15.2, 15, 6.4, Math.PI * 0.95, Math.PI * 1.85)
  ctx.stroke()
}

function redo(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.translate(30, 0)
  ctx.scale(-1, 1)
  undo(ctx)
  ctx.restore()
}

function trash(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(7, 10)
  ctx.lineTo(23, 10)
  ctx.moveTo(11, 10)
  ctx.lineTo(11.6, 7)
  ctx.lineTo(18.4, 7)
  ctx.lineTo(19, 10)
  ctx.moveTo(9, 10)
  ctx.lineTo(10.2, 23)
  ctx.lineTo(19.8, 23)
  ctx.lineTo(21, 10)
  ctx.stroke()
}

function copy(ctx: CanvasRenderingContext2D) {
  ctx.strokeRect(10, 10, 12, 12)
  ctx.strokeRect(7, 7, 12, 12)
}

function comment(ctx: CanvasRenderingContext2D) {
  ctx.beginPath()
  ctx.moveTo(6, 7)
  ctx.lineTo(24, 7)
  ctx.lineTo(24, 18)
  ctx.lineTo(14, 18)
  ctx.lineTo(9.5, 23)
  ctx.lineTo(9.5, 18)
  ctx.lineTo(6, 18)
  ctx.closePath()
  ctx.stroke()
}

function kebab(ctx: CanvasRenderingContext2D) {
  for (const y of [10, 15, 20]) {
    ctx.beginPath()
    ctx.arc(15, y, 1.4, 0, Math.PI * 2)
    ctx.fill()
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}
