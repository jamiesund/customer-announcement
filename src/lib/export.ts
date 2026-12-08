import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import type { PreparedLogo } from './logo'
import { heroPhase, prepareRender, renderFrame, rollArrowSeed } from './render'
import { FPS, FRAME_COUNT, type Format, type Settings } from './types'

export function canExportVideo(): boolean {
  return typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoFrame' in window
}

/** H.264 profiles to try, best first. Level 5.1 comfortably covers 1080×1920. */
const CODECS = ['avc1.640033', 'avc1.64002a', 'avc1.4d0033', 'avc1.42e033']

async function pickConfig(width: number, height: number): Promise<VideoEncoderConfig> {
  // ~0.15 bits per pixel per frame: crisp for flat logo artwork without bloated files.
  const bitrate = Math.round(width * height * FPS * 0.15)
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = { codec, width, height, bitrate, framerate: FPS }
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config)
      if (supported) return config
    } catch {
      // try the next one
    }
  }
  throw new Error('This browser cannot encode H.264 video. Try the latest Chrome or Edge.')
}

const nextTick = () => new Promise((r) => setTimeout(r, 0))

export async function exportVideo(
  settings: Settings,
  logo: PreparedLogo | null,
  format: Format,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  await prepareRender()
  const { width, height } = format
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!

  const config = await pickConfig(width, height)
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: FPS },
    fastStart: 'in-memory',
  })

  let encodeError: unknown = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encodeError = e
    },
  })
  encoder.configure(config)

  const frameDuration = 1_000_000 / FPS
  const arrowSeed = rollArrowSeed()
  try {
    for (let i = 0; i < FRAME_COUNT; i++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
      if (encodeError) throw encodeError

      renderFrame(ctx, width, height, i / FRAME_COUNT, settings, logo, arrowSeed)
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameDuration), duration: Math.round(frameDuration) })
      encoder.encode(frame, { keyFrame: i % FPS === 0 })
      frame.close()

      // Apply back-pressure and keep the UI responsive.
      while (encoder.encodeQueueSize > 6) await nextTick()
      if (i % 4 === 0) {
        onProgress(i / FRAME_COUNT)
        await nextTick()
      }
    }
    await encoder.flush()
    if (encodeError) throw encodeError
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }

  muxer.finalize()
  onProgress(1)
  return new Blob([muxer.target.buffer], { type: 'video/mp4' })
}

export async function renderThumbnail(settings: Settings, logo: PreparedLogo | null): Promise<Blob | null> {
  const width = 640
  const height = 360
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  await prepareRender()
  // Render a 1920×1080 composition at a third of the size so it matches the landscape export.
  ctx.scale(width / 1920, height / 1080)
  renderFrame(ctx, 1920, 1080, heroPhase(settings.style), settings, logo)
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85))
}

export function fileNameFor(projectName: string, format: Format): string {
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'logo-loop'
  return `${slug}-${format.ratio.replace(':', 'x')}-${format.width}x${format.height}.mp4`
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
