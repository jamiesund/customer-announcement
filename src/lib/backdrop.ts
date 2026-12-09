import type { ThemeColors } from './tokens'

/** Solid canvas fill in the active theme. */
export function paintBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, theme: ThemeColors) {
  ctx.fillStyle = theme.background
  ctx.fillRect(0, 0, W, H)
}
