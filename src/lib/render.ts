import type { PreparedLogo } from './logo'
import { renderPenFrame } from './penFrame'
import type { Settings } from './types'

/**
 * Draws one frame of the pen loop. The pen writes the intro, then the logo.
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
) {
  renderPenFrame(ctx, W, H, phase, s, logo)
}
