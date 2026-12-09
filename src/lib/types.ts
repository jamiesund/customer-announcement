import { tokens, type ThemeId } from './tokens'

export type { ThemeId }

export const LOOP_SECONDS = 8
export const FPS = 30
export const FRAME_COUNT = LOOP_SECONDS * FPS

export type CaptionSize = 'small' | 'medium' | 'large'
export type AnimationStyle = 'pen' | 'arrows' | 'wall'
export type ShapeKind = 'arrow' | 'heart' | 'star'

export function shapeOf(value: string | undefined): ShapeKind {
  return value === 'heart' || value === 'star' ? value : 'arrow'
}

/** tldraw's shape palette, in the same order as the style panel. */
export const SHAPE_PALETTE = [
  { id: 'black', label: 'Black', hex: tokens.shape.black },
  { id: 'grey', label: 'Grey', hex: tokens.shape.grey },
  { id: 'light-violet', label: 'Light violet', hex: tokens.shape.lightViolet },
  { id: 'violet', label: 'Violet', hex: tokens.shape.violet },
  { id: 'blue', label: 'Blue', hex: tokens.shape.blue },
  { id: 'light-blue', label: 'Light blue', hex: tokens.shape.lightBlue },
  { id: 'yellow', label: 'Yellow', hex: tokens.shape.yellow },
  { id: 'orange', label: 'Orange', hex: tokens.shape.orange },
  { id: 'green', label: 'Green', hex: tokens.shape.green },
  { id: 'light-green', label: 'Light green', hex: tokens.shape.lightGreen },
  { id: 'light-red', label: 'Light red', hex: tokens.shape.lightRed },
  { id: 'red', label: 'Red', hex: tokens.shape.red },
] as const

export type ShapeColor = (typeof SHAPE_PALETTE)[number]['id']

const DEFAULT_SHAPE_COLOR: Record<ShapeKind, ShapeColor> = {
  arrow: 'light-green',
  heart: 'red',
  star: 'yellow',
}

export type ShapeColors = Partial<Record<ShapeKind, ShapeColor>>

/** That shape's chosen colour, or its own default. A choice never carries to another shape. */
export function shapeColorOf(shape: ShapeKind, colors: ShapeColors | undefined): (typeof SHAPE_PALETTE)[number] {
  const chosen = SHAPE_PALETTE.find((color) => color.id === colors?.[shape])
  if (chosen) return chosen
  return SHAPE_PALETTE.find((color) => color.id === DEFAULT_SHAPE_COLOR[shape])!
}

/** How many arrows the Arrows effect places around the logo. */
export const ARROW_COUNT_MIN = 6
export const ARROW_COUNT_MAX = 24

export function arrowCountOf(value: number | undefined): number {
  const n = Math.round(value ?? 16)
  if (!Number.isFinite(n)) return 16
  return Math.max(ARROW_COUNT_MIN, Math.min(ARROW_COUNT_MAX, n))
}

/** A new wall arrangement. Zero is reserved so a missing seed can be detected. */
export function rollWallSeed(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  const n = buf[0] & 0x7fffffff
  return n === 0 ? 1 : n
}

export function wallSeedOf(value: number | undefined): number {
  const n = Math.round(value ?? 0)
  if (!Number.isFinite(n) || n <= 0) return 1
  return n
}

export type IntroWhen = 'before' | 'after'

export function themeOf(value: unknown): ThemeId {
  return value === 'dark' ? 'dark' : 'light'
}

/** Frames direction. Centre zooms into the grid. Diagonal travels bottom-left to top-right. Horizontal travels a row. */
export type WallMotion = 'centre' | 'diagonal' | 'horizontal'

export function wallMotionOf(value: unknown): WallMotion {
  if (value === 'horizontal') return 'horizontal'
  if (value === 'diagonal' || value === 'slide') return 'diagonal'
  return 'centre'
}

/** tldraw's text fonts: Draw, Sans, Serif, Mono. */
export type CaptionFont = 'draw' | 'sans' | 'serif' | 'mono'

export function captionFontOf(value: unknown): CaptionFont {
  return value === 'sans' || value === 'serif' || value === 'mono' ? value : 'draw'
}

export function introWhenOf(value: unknown): IntroWhen {
  return value === 'after' ? 'after' : 'before'
}

export const PEN_CAPTION_LIMIT = 28
export const PEN_CAPTIONS = [
  'Welcome',
  'Welcome on board',
  'New SDK customer',
  'Made with tldraw',
] as const

export function isPenPreset(text: string): boolean {
  return (PEN_CAPTIONS as readonly string[]).includes(text.trim())
}

export interface Settings {
  /** Logo size relative to the short side of the frame, 0.2 – 0.6 */
  logoScale: number
  /** Canvas theme. Light unless a light logo, or the Background control, says otherwise. */
  theme: ThemeId
  /** Background colours are picked automatically from the logo. */
  bgColor: string
  bgColor2: string
  accentColor: string
  captionText: string
  /** Draw only. Which tldraw typeface types the intro. */
  captionFont: CaptionFont
  captionSize: CaptionSize
  /** Draw and Frames. When the intro types on, relative to the logo. */
  introWhen: IntroWhen
  /** Pen writes the intro. Shapes fly in around the logo. Logo wall sets it on a card. */
  style: AnimationStyle
  /** Which shape the Shapes effect draws. */
  shape: ShapeKind
  /** A palette colour chosen for one shape. Missing shapes keep their own default. */
  shapeColors: ShapeColors
  /** Shapes placed around the logo, between ARROW_COUNT_MIN and ARROW_COUNT_MAX. */
  arrowCount: number
  /** Shuffles the 24 wall logos. Stable for one video, new for each project. */
  wallSeed: number
  /** Frames. Centre, diagonal, or a horizontal row. */
  wallMotion: WallMotion
  formats: string[]
  previewFormat: string
}

export interface Format {
  id: string
  label: string
  ratio: string
  width: number
  height: number
  use: string
}

export const FORMATS: Format[] = [
  { id: 'landscape', label: 'YouTube, X, LinkedIn', ratio: '16:9', width: 1920, height: 1080, use: 'YouTube, X, LinkedIn' },
  { id: 'square', label: 'Instagram, LinkedIn, X', ratio: '1:1', width: 1080, height: 1080, use: 'Instagram, LinkedIn, X feed' },
  { id: 'classic', label: 'Slides, web embeds', ratio: '4:3', width: 1440, height: 1080, use: 'Slides, web embeds' },
  { id: 'portrait', label: 'Instagram, LinkedIn', ratio: '4:5', width: 1080, height: 1350, use: 'Instagram & LinkedIn feed' },
  { id: 'vertical', label: 'Stories, Reels, TikTok, Shorts', ratio: '9:16', width: 1080, height: 1920, use: 'Stories, Reels, TikTok, Shorts' },
  { id: 'link', label: 'LinkedIn, Facebook', ratio: '1.91:1', width: 1200, height: 628, use: 'LinkedIn & Facebook link posts' },
  { id: 'landscape-hd', label: 'YouTube, X, LinkedIn (small)', ratio: '16:9', width: 1280, height: 720, use: 'Smaller file for quick sharing' },
]

export function getFormat(id: string): Format {
  return FORMATS.find((f) => f.id === id) ?? FORMATS[0]
}

export interface Palette {
  name: string
  /** Background colours are picked automatically from the logo. */
  bgColor: string
  bgColor2: string
  accentColor: string
}

/** Captions an effect sets itself. Anything else is a choice the user made. */
const STOCK_CAPTIONS = new Set(['', 'Welcome on board', 'New SDK customer'])

/** Draw and Frames start with a caption. A caption the user edited is left alone. */
export function withStyleDefaults(settings: Settings, style: AnimationStyle): Settings {
  if (style === settings.style) return settings
  const next: Settings = { ...settings, style }
  if (!STOCK_CAPTIONS.has(settings.captionText.trim())) return next
  if (style === 'pen') {
    next.captionText = 'New SDK customer'
    // Shapes hides Appear, so a leftover Before is still the old default.
    if (settings.style === 'arrows' && settings.introWhen === 'before') next.introWhen = 'after'
    return next
  }
  if (style === 'wall') {
    next.captionText = 'Welcome on board'
  }
  return next
}

export const DEFAULT_SETTINGS: Settings = {
  logoScale: 0.4,
  theme: 'light',
  bgColor: '#f7f7f5',
  bgColor2: '#e6e6e1',
  accentColor: '#3a3a3c',
  captionText: 'New SDK customer',
  captionFont: 'draw',
  captionSize: 'medium',
  introWhen: 'after',
  style: 'pen',
  shape: 'arrow',
  shapeColors: {},
  arrowCount: 16,
  wallSeed: 1,
  wallMotion: 'centre',
  formats: ['landscape', 'square', 'classic'],
  previewFormat: 'landscape',
}

export interface ProjectRecord {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  settings: Settings
  logoName: string | null
  thumbnail: Blob | null
}
