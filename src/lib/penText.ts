import { layoutHandwriting } from './penHand'
import type { Pt } from './penTrace'
import { PEN_CAPTION_LIMIT } from './types'

export interface PenText {
  width: number
  height: number
  /** Centre-lines the pen travels. Each array is one pen-down gesture. */
  strokes: Pt[][]
}

const cache = new Map<string, PenText>()

export function penIntro(text: string): string {
  return text.trim().slice(0, PEN_CAPTION_LIMIT)
}

export function preparePenText(text: string): PenText | null {
  const intro = penIntro(text)
  if (!intro) return null
  const hit = cache.get(intro)
  if (hit) return hit
  const art = layoutHandwriting(intro)
  cache.set(intro, art)
  return art
}
