/**
 * tldraw SDK tokens. This module is the only place these values are written
 * down. CSS variables are generated from the light theme in main.tsx. The video
 * canvas reads `themes` for the active light or dark background.
 *
 * `space`, `radius`, `font.size`, and `dot` are pixel amounts as numbers.
 */

export const tokens = {
  color: {
    background: '#F9FAFB',
    panel: '#FCFCFC',
    panelContrast: '#FFFFFF',
    low: '#EDF0F2',
    lowBorder: '#E7EBEE',
    divider: '#E8E8E8',
    text: '#000000',
    text0: '#1C1C1C',
    text1: '#2E2E2E',
    text3: '#6E7477',
    textDisabled: '#888D91',
    muted0: 'rgba(0, 0, 0, 0.02)',
    muted2: 'rgba(0, 0, 0, 0.043)',
    hint: 'rgba(0, 0, 0, 0.055)',
    primary: '#3182ED',
    onPrimary: '#FFFFFF',
    selectionStroke: '#3182ED',
    selectionFill: 'rgba(31, 143, 255, 0.24)',
    focus: '#2D67D2',
    tooltip: '#090B0C',
    commentYou: '#EC5E41',
  },
  shape: {
    black: '#1D1D1D',
    grey: '#9FA8B2',
    lightViolet: '#E085F4',
    violet: '#AE3EC9',
    blue: '#4465E9',
    lightBlue: '#4BA1F1',
    yellow: '#F1AC4B',
    orange: '#E16919',
    green: '#099268',
    lightGreen: '#4CB05E',
    lightRed: '#F87777',
    red: '#E03131',
  },
  space: {
    1: 2,
    2: 4,
    3: 8,
    4: 12,
    5: 16,
    6: 20,
    7: 28,
    8: 32,
    9: 64,
    10: 72,
    tool: 48,
    control: 40,
  },
  radius: {
    0: 2,
    1: 4,
    2: 6,
    3: 9,
    4: 11,
    button: 8,
  },
  shadow: {
    1: '0px 1px 2px #00000040, 0px 1px 3px #00000017',
    2: '0px 0px 2px #00000029, 0px 2px 3px #0000003d, 0px 2px 6px #0000001a, inset 0px 0px 0px 1px #fff',
    3: '0px 1px 2px #00000047, 0px 2px 6px #00000024, inset 0px 0px 0px 1px #fff',
    4: '0px 0px 3px #00000030, 0px 5px 4px #00000029, 0px 2px 16px #0000000f, inset 0px 0px 0px 1px #fff',
    /** Comment pin while open or hovered: shadow-3 without the inset stroke. */
    pinOpen: '0px 1px 2px #00000047, 0px 2px 6px #00000024',
    /** Focused field: 1.5px primary ring, then shadow-2. */
    focusRing:
      '0px 0px 0px 1.5px var(--tl-color-primary), 0px 0px 2px #00000029, 0px 2px 3px #0000003d, 0px 2px 6px #0000001a, inset 0px 0px 0px 1px #fff',
  },
  font: {
    ui: 'Inter, system-ui, sans-serif',
    weight: 500,
    semibold: 600,
    size: {
      xs: 11,
      sm: 12,
      base: 14,
      md: 16,
    },
    label: {
      size: 10,
      weight: 600,
      tracking: '0.04em',
    },
  },
  /** Notification dot, in px. The ring is drawn in the surrounding surface colour. */
  dot: {
    size: 6,
    ring: 1.5,
  },
} as const

export type ThemeId = 'light' | 'dark'

/**
 * Colours the video canvas paints. Light values are the SDK tokens above.
 * Dark values are tldraw's dark theme. Frame cards use panel in the dark
 * theme. Their border uses divider. Toolbar icons use text-0 in the dark
 * theme, the nearest given text colour.
 */
export interface ThemeColors {
  background: string
  low: string
  panel: string
  card: string
  cardBorder: string
  label: string
  text0: string
  text1: string
  ink: string
  cursorEdge: string
  cursorInk: string
}

export const themes: Record<ThemeId, ThemeColors> = {
  light: {
    background: tokens.color.background,
    low: tokens.color.low,
    panel: tokens.color.panel,
    card: tokens.color.panelContrast,
    cardBorder: tokens.color.lowBorder,
    label: tokens.color.text3,
    text0: tokens.color.text0,
    text1: tokens.color.text1,
    ink: tokens.shape.black,
    cursorEdge: tokens.color.panelContrast,
    cursorInk: tokens.shape.black,
  },
  dark: {
    background: '#101011',
    low: '#1a1a1c',
    panel: '#202025',
    card: '#202025',
    cardBorder: '#33333d',
    label: '#bdc0c2',
    text0: '#f1eeee',
    text1: '#f1eeee',
    ink: tokens.color.onPrimary,
    cursorEdge: '#f1eeee',
    cursorInk: '#101011',
  },
}

export type ShadowLayer = {
  inset: boolean
  offsetX: number
  offsetY: number
  blur: number
  spread: number
  color: string
}

/** Splits a CSS box-shadow into layers whose pixel offsets can be scaled for canvas. */
export function shadowLayers(value: string): ShadowLayer[] {
  return value.split(/,(?![^(]*\))/).map((part) => {
    let rest = part.trim()
    let inset = false
    if (rest.startsWith('inset')) {
      inset = true
      rest = rest.slice('inset'.length).trim()
    }
    const colorMatch = rest.match(/(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}|var\([^)]+\))$/)
    if (!colorMatch || colorMatch.index === undefined) throw new Error(`Unparsed shadow layer: ${part}`)
    const nums = rest
      .slice(0, colorMatch.index)
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((n) => parseFloat(n))
    const [offsetX = 0, offsetY = 0, blur = 0, spread = 0] = nums
    return { inset, offsetX, offsetY, blur, spread, color: colorMatch[1] }
  })
}

/** Design pixels multiplied by the frame's current scale (frame px per design px). */
export function scaled(px: number, scale: number): number {
  return px * scale
}

const px = (n: number) => `${n}px`

/** CSS custom properties, using the tldraw `--tl-*` names. */
export function tokenCssVariables(): Record<string, string> {
  const vars: Record<string, string> = {}
  const colorName: Record<keyof typeof tokens.color, string> = {
    background: '--tl-color-background',
    panel: '--tl-color-panel',
    panelContrast: '--tl-color-panel-contrast',
    low: '--tl-color-low',
    lowBorder: '--tl-color-low-border',
    divider: '--tl-color-divider',
    text: '--tl-color-text',
    text0: '--tl-color-text-0',
    text1: '--tl-color-text-1',
    text3: '--tl-color-text-3',
    textDisabled: '--tl-color-text-disabled',
    muted0: '--tl-color-muted-0',
    muted2: '--tl-color-muted-2',
    hint: '--tl-color-hint',
    primary: '--tl-color-primary',
    onPrimary: '--tl-color-on-primary',
    selectionStroke: '--tl-color-selection-stroke',
    selectionFill: '--tl-color-selection-fill',
    focus: '--tl-color-focus',
    tooltip: '--tl-color-tooltip',
    commentYou: '--tl-color-comment-you',
  }
  for (const [key, name] of Object.entries(colorName)) {
    vars[name] = tokens.color[key as keyof typeof tokens.color]
  }
  const shapeName: Record<keyof typeof tokens.shape, string> = {
    black: '--tl-color-shape-black',
    grey: '--tl-color-shape-grey',
    lightViolet: '--tl-color-shape-light-violet',
    violet: '--tl-color-shape-violet',
    blue: '--tl-color-shape-blue',
    lightBlue: '--tl-color-shape-light-blue',
    yellow: '--tl-color-shape-yellow',
    orange: '--tl-color-shape-orange',
    green: '--tl-color-shape-green',
    lightGreen: '--tl-color-shape-light-green',
    lightRed: '--tl-color-shape-light-red',
    red: '--tl-color-shape-red',
  }
  for (const [key, name] of Object.entries(shapeName)) {
    vars[name] = tokens.shape[key as keyof typeof tokens.shape]
  }
  for (const [key, value] of Object.entries(tokens.space)) vars[`--tl-space-${key}`] = px(value)
  for (const [key, value] of Object.entries(tokens.radius)) vars[`--tl-radius-${key}`] = px(value)
  const shadowName: Record<keyof typeof tokens.shadow, string> = {
    1: '--tl-shadow-1',
    2: '--tl-shadow-2',
    3: '--tl-shadow-3',
    4: '--tl-shadow-4',
    pinOpen: '--tl-shadow-pin-open',
    focusRing: '--tl-shadow-focus-ring',
  }
  for (const [key, name] of Object.entries(shadowName)) {
    vars[name] = tokens.shadow[key as keyof typeof tokens.shadow]
  }
  vars['--tl-font-ui'] = tokens.font.ui
  vars['--tl-font-weight'] = String(tokens.font.weight)
  vars['--tl-font-weight-semibold'] = String(tokens.font.semibold)
  vars['--tl-font-size-xs'] = px(tokens.font.size.xs)
  vars['--tl-font-size-sm'] = px(tokens.font.size.sm)
  vars['--tl-font-size-base'] = px(tokens.font.size.base)
  vars['--tl-font-size-md'] = px(tokens.font.size.md)
  vars['--tl-font-size-label'] = px(tokens.font.label.size)
  vars['--tl-font-label-weight'] = String(tokens.font.label.weight)
  vars['--tl-font-label-tracking'] = tokens.font.label.tracking
  vars['--tl-size-dot'] = px(tokens.dot.size)
  vars['--tl-size-dot-ring'] = px(tokens.dot.ring)
  return vars
}
