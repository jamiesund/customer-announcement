import { renderArrowFrame, rollArrowSeed, whenBadgeReady } from './arrowFrame'
import type { PreparedLogo } from './logo'
import { renderPenFrame } from './penFrame'
import type { AnimationStyle, Settings } from './types'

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
  if (s.style === 'arrows') {
    renderArrowFrame(ctx, W, H, phase, s, logo, arrowSeed)
    return
  }
  renderPenFrame(ctx, W, H, phase, s, logo)
}

export { rollArrowSeed }

/** A frame where the effect has landed, used for still thumbnails. */
export function heroPhase(style: AnimationStyle): number {
  return style === 'arrows' ? 0.5 : 0.96
}

/** Loads artwork the arrows effect draws, so export does not start before it. */
export function prepareRender(): Promise<void> {
  return whenBadgeReady()
}
