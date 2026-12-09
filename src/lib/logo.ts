import { contrastRatio, hexToRgb, luminance, mix, rgbToHex, saturation, type RGB } from './color'
import { themes, type ThemeColors } from './tokens'
import type { Palette, ThemeId } from './types'

/** A logo at least this bright is treated as light, and the canvas switches to dark. */
const LIGHT_LOGO = 0.8

/** Longest side of the rasterised logo. Large enough to stay crisp at 1920px output. */
const MAX_RASTER = 2048

export interface PreparedLogo {
  /** Trimmed, rasterised logo. */
  image: HTMLCanvasElement
  width: number
  height: number
  /** Weighted average colour of the visible pixels. */
  averageColor: RGB
  /** Most common saturated colours, best first. */
  brandColors: string[]
  /** A sample of visible pixel colours, used for contrast checks. */
  samples: RGB[]
  /** True when the image has no transparent pixels (e.g. a logo on a white box). */
  isOpaque: boolean
  /** True when the upload was an SVG, so it can be redrawn in white on a dark canvas. */
  svg: boolean
  /** White ink for an SVG on a dark background. Null for PNG uploads. */
  white: HTMLCanvasElement | null
  /** Vertical centre of the visible ink, as a fraction of `height` from the top. */
  centerY: number
}

export const ACCEPTED_TYPES = 'image/svg+xml,image/png,.svg,.png'

export function isAcceptedFile(file: File): boolean {
  return /\.(svg|png)$/i.test(file.name) || file.type === 'image/svg+xml' || file.type === 'image/png'
}

async function isSvg(blob: Blob): Promise<boolean> {
  if (blob.type === 'image/svg+xml') return true
  if (blob.type === 'image/png') return false
  const head = await blob.slice(0, 512).text()
  return /<svg|<\?xml/i.test(head)
}

/** Ensure the SVG has explicit width/height so it rasterises at a useful size. */
async function normalizeSvg(blob: Blob): Promise<Blob> {
  const text = await blob.text()
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  if (!svg || svg.nodeName.toLowerCase() !== 'svg') throw new Error('This SVG could not be read.')

  let w = parseFloat(svg.getAttribute('width') ?? '')
  let h = parseFloat(svg.getAttribute('height') ?? '')
  const viewBox = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  const hasPercent = /%/.test(svg.getAttribute('width') ?? '') || /%/.test(svg.getAttribute('height') ?? '')

  if (viewBox && viewBox.length === 4 && (!w || !h || hasPercent)) {
    w = viewBox[2]
    h = viewBox[3]
  }
  if (!w || !h) {
    w = 512
    h = 512
  }
  if (!viewBox) svg.setAttribute('viewBox', `0 0 ${w} ${h}`)

  const scale = MAX_RASTER / Math.max(w, h)
  svg.setAttribute('width', String(Math.round(w * scale)))
  svg.setAttribute('height', String(Math.round(h * scale)))
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This image could not be loaded.'))
    }
    img.src = url
  })
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export async function prepareLogo(blob: Blob): Promise<PreparedLogo> {
  const svg = await isSvg(blob)
  const img = await loadImage(svg ? await normalizeSvg(blob) : blob)
  const nw = img.naturalWidth || img.width
  const nh = img.naturalHeight || img.height
  if (!nw || !nh) throw new Error('This image has no size.')

  const scale = Math.min(1, MAX_RASTER / Math.max(nw, nh))
  const full = makeCanvas(nw * scale, nh * scale)
  const fctx = full.getContext('2d', { willReadFrequently: true })!
  fctx.drawImage(img, 0, 0, full.width, full.height)

  // Trim transparent padding so every logo is measured by its visible ink.
  const { data, width, height } = fctx.getImageData(0, 0, full.width, full.height)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let opaque = true
  let weight = 0
  let weightY = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3]
      if (a < 250) opaque = false
      if (a > 8) {
        weight += a
        weightY += a * y
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) throw new Error('This image appears to be empty.')

  const tw = maxX - minX + 1
  const th = maxY - minY + 1
  const trimmed = makeCanvas(tw, th)
  trimmed.getContext('2d')!.drawImage(full, minX, minY, tw, th, 0, 0, tw, th)

  const { averageColor, brandColors, samples } = analyzeColors(trimmed)
  const white = svg ? whiteSvg(trimmed) : null

  return {
    image: trimmed,
    width: tw,
    height: th,
    averageColor,
    brandColors,
    samples,
    isOpaque: opaque,
    svg,
    white,
    centerY: weight > 0 ? (weightY / weight - minY) / th : 0.5,
  }
}

/** The logo to draw. SVG uploads become white ink on a dark canvas. */
export function logoOnDark(logo: PreparedLogo, theme: ThemeColors): CanvasImageSource {
  if (logo.svg && logo.white && theme.background === themes.dark.background) return logo.white
  return logo.image
}

/** White ink, unless the mark is already white — then the original stays. */
function whiteSvg(image: HTMLCanvasElement): HTMLCanvasElement {
  const painted = whiteInk(image, image.width, image.height)
  return hasVisibleInk(painted) ? painted : image
}

function hasVisibleInk(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= 8) return true
  }
  return false
}

function analyzeColors(source: HTMLCanvasElement): { averageColor: RGB; brandColors: string[]; samples: RGB[] } {
  const size = 64
  const s = Math.min(1, size / Math.max(source.width, source.height))
  const c = makeCanvas(source.width * s, source.height * s)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0, c.width, c.height)
  const { data } = ctx.getImageData(0, 0, c.width, c.height)

  let r = 0
  let g = 0
  let b = 0
  let total = 0
  const samples: RGB[] = []
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>()

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255
    if (a < 0.5) continue
    r += data[i] * a
    g += data[i + 1] * a
    b += data[i + 2] * a
    total += a
    const rgb: RGB = [data[i], data[i + 1], data[i + 2]]
    samples.push(rgb)
    if (saturation(rgb) < 0.25) continue
    const lum = luminance(rgb)
    if (lum < 0.02 || lum > 0.9) continue
    const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4)
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
    bucket.count++
    bucket.r += rgb[0]
    bucket.g += rgb[1]
    bucket.b += rgb[2]
    buckets.set(key, bucket)
  }

  const averageColor: RGB = total ? [r / total, g / total, b / total] : [0, 0, 0]
  const sorted = [...buckets.values()].sort((x, y) => y.count - x.count)
  const brandColors: string[] = []
  for (const bucket of sorted) {
    const hex = rgbToHex([bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count])
    const tooClose = brandColors.some((existing) => colorDistance(existing, hex) < 60)
    if (!tooClose) brandColors.push(hex)
    if (brandColors.length >= 3) break
  }
  return { averageColor, brandColors, samples }
}

function colorDistance(a: string, b: string): number {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  return Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2])
}

/**
 * Average relative luminance (0–1) of the visible logo.
 * Drawn into a 64×64 canvas. Pixels with alpha under 0.1 are ignored.
 */
export function getLogoLuminance(image: CanvasImageSource): number {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size)
  let sum = 0
  let count = 0
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255
    if (alpha < 0.1) continue
    sum += luminance([data[i], data[i + 1], data[i + 2]])
    count++
  }
  return count ? sum / count : 0
}

export function themeForLogo(image: CanvasImageSource): ThemeId {
  return getLogoLuminance(image) >= LIGHT_LOGO ? 'dark' : 'light'
}

/**
 * A white copy of a dark mark. Near-white plates (a logo sat on a white box)
 * are dropped so only the ink remains.
 */
export function whiteInk(image: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue
    const lum = (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) / 255
    if (lum > 0.92) {
      data[i + 3] = 0
      continue
    }
    data[i] = 255
    data[i + 1] = 255
    data[i + 2] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}

/** Used when a logo has no clear brand colour (e.g. black, white or grey only). */
export const NEUTRAL_PALETTES: Palette[] = [
  { name: 'Neutral light', bgColor: '#f7f7f5', bgColor2: '#e6e6e1', accentColor: '#3a3a3c' },
  { name: 'Neutral dark', bgColor: '#141517', bgColor2: '#2b2e34', accentColor: '#9aa0aa' },
]

/** Palettes derived from the logo's main brand colour. */
export function logoPalettes(logo: PreparedLogo): Palette[] {
  const brand = logo.brandColors[0]
  if (!brand) return []
  return [
    {
      name: 'Logo light',
      bgColor: mix(brand, '#ffffff', 0.92),
      bgColor2: mix(brand, '#ffffff', 0.75),
      accentColor: brand,
    },
    {
      name: 'Logo dark',
      bgColor: mix(brand, '#000000', 0.72),
      bgColor2: mix(brand, '#000000', 0.35),
      accentColor: mix(brand, '#ffffff', 0.5),
    },
    {
      name: 'Logo bold',
      bgColor: brand,
      bgColor2: mix(brand, '#000000', 0.3),
      accentColor: mix(brand, '#ffffff', 0.7),
    },
  ]
}

/**
 * Share of the logo (0 – 1) that would be hard to see against `background`.
 * Checks individual pixels so a dark wordmark next to a bright icon is still caught.
 */
export function lowContrastShare(logo: PreparedLogo, background: RGB): number {
  if (!logo.samples.length) return 0
  let low = 0
  for (const px of logo.samples) if (contrastRatio(px, background) < 1.6) low++
  return low / logo.samples.length
}
