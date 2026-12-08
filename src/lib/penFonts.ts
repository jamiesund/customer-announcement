import { type CaptionFont } from './types'

/** Family names from tldraw's DefaultFontFamilies. The files are the SDK's regular faces. */
const FAMILY: Record<CaptionFont, string> = {
  draw: 'tldraw_draw',
  sans: 'tldraw_sans',
  serif: 'tldraw_serif',
  mono: 'tldraw_mono',
}

const FILE: Record<CaptionFont, string> = {
  draw: 'tldraw-draw.woff2',
  sans: 'tldraw-sans.woff2',
  serif: 'tldraw-serif.woff2',
  mono: 'tldraw-mono.woff2',
}

const FALLBACK: Record<CaptionFont, string> = {
  draw: 'sans-serif',
  sans: 'sans-serif',
  serif: 'serif',
  mono: 'monospace',
}

/** tldraw text line height. */
export const PEN_LINE_HEIGHT = 1.35

export function penFontFamily(font: CaptionFont): string {
  return `${FAMILY[font]}, ${FALLBACK[font]}`
}

export function penFont(font: CaptionFont, size: number): string {
  return `normal ${size}px ${penFontFamily(font)}`
}

let ready: Promise<void> | null = null

/** Loads the four tldraw text faces so canvas text matches the SDK. */
export function whenPenFontsReady(): Promise<void> {
  if (!ready) {
    const fonts = ['draw', 'sans', 'serif', 'mono'] as const
    ready = Promise.all(
      fonts.map(async (font) => {
        const face = new FontFace(FAMILY[font], `url(${import.meta.env.BASE_URL}fonts/${FILE[font]})`, {
          weight: 'normal',
          style: 'normal',
        })
        document.fonts.add(await face.load())
      }),
    ).then(() => undefined)
  }
  return ready
}

void whenPenFontsReady()
