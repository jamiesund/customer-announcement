import { renderArrowFrame, rollArrowSeed, whenBadgeReady } from './arrowFrame'
import type { PreparedLogo } from './logo'
import { whenPenFontsReady } from './penFonts'
import { renderPenFrame } from './penFrame'
import { themes } from './tokens'
import { LOOP_SECONDS, themeOf, type AnimationStyle, type Settings } from './types'
import { renderWallFrame, whenWallReady } from './wallFrame'

/**
 * Draws one frame of the loop.
 *
 * @param phase 0 – 1, position within the loop
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  phase: number,
  s: Settings,
  logo: PreparedLogo | null,
  arrowSeed = 1,
) {
  const theme = themes[themeOf(s.theme)]
  if (s.style === 'arrows') {
    renderArrowFrame(ctx, W, H, phase, s, logo, theme, arrowSeed)
    return
  }
  if (s.style === 'wall') {
    renderWallFrame(ctx, W, H, phase, s, logo, theme)
    return
  }
  renderPenFrame(ctx, W, H, phase, s, logo, theme)
}

export { rollArrowSeed }

/** A frame where the effect has landed, used for still thumbnails. */
export function heroPhase(style: AnimationStyle): number {
  if (style === 'arrows') return 0.5
  if (style === 'wall') return 5.5 / LOOP_SECONDS
  return 0.86
}

/** Loads artwork the effects draw, so export does not start before it. */
export function prepareRender(): Promise<void> {
  return Promise.all([whenBadgeReady(), whenWallReady(), whenPenFontsReady()]).then(() => undefined)
}
