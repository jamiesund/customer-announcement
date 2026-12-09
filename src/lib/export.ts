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

export function archiveName(projectName: string): string {
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'logo-loop'
  return `${slug}-videos.zip`
}

/** One zip of every video. This browser only keeps a single automatic download. */
export async function zipStoredFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const parts: BlobPart[] = []
  const central: Uint8Array[] = []
  let offset = 0
  const now = new Date()
  const time = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f)
  const date = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0xf) << 5) | (now.getDate() & 0x1f)

  for (const file of files) {
    const data = new Uint8Array(await file.blob.arrayBuffer())
    const nameBytes = new TextEncoder().encode(file.name)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(8, 0, true)
    local.setUint16(10, time, true)
    local.setUint16(12, date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true)
    parts.push(new Uint8Array(local.buffer) as BlobPart, nameBytes as BlobPart, data as BlobPart)

    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    entry.setUint16(6, 20, true)
    entry.setUint16(12, time, true)
    entry.setUint16(14, date, true)
    entry.setUint32(16, crc, true)
    entry.setUint32(20, data.length, true)
    entry.setUint32(24, data.length, true)
    entry.setUint16(28, nameBytes.length, true)
    entry.setUint32(42, offset, true)
    central.push(new Uint8Array(entry.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }

  const directoryOffset = offset
  let directorySize = 0
  for (const part of central) {
    parts.push(part as BlobPart)
    directorySize += part.byteLength
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, directorySize, true)
  end.setUint32(16, directoryOffset, true)
  parts.push(new Uint8Array(end.buffer))
  return new Blob(parts, { type: 'application/zip' })
}

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let crc = n
  for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  CRC_TABLE[n] = crc >>> 0
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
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

/** Cursor's browser can open the save dialog, then rejects the write. */
function pickerCanWrite(): boolean {
  return typeof navigator === 'undefined' || !/\bCursor\//.test(navigator.userAgent)
}

type SaveFilePicker = (options?: {
  suggestedName?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}) => Promise<FileSystemFileHandle>

export interface ExportWriter {
  format: Format
  write: (blob: Blob) => Promise<void>
  cancel: () => Promise<void>
}

export interface ExportPick {
  writers: ExportWriter[]
  /** The browser refused a save prompt, so later videos were not asked. */
  blocked: string | null
}

/**
 * Ask for each video, and open that file for writing as soon as its prompt is
 * accepted. Call this from the export click so the first prompt still has the
 * user's gesture. Rendering waits until these prompts are done.
 */
export async function collectExportWriters(
  projectName: string,
  formats: Format[],
  active: () => boolean = () => true,
): Promise<ExportPick | 'download'> {
  // Several sizes are one zip. A save prompt per video is what the live site was doing.
  if (formats.length > 1 || !pickerCanWrite()) return 'download'
  const writers: ExportWriter[] = []
  for (const format of formats) {
    if (!active()) return { writers, blocked: null }
    const opened = await openExportWriter(projectName, format)
    if (opened === 'download') {
      // This browser can show a save prompt but cannot write the file.
      // Keep any files already opened, and download the rest.
      return writers.length > 0 ? { writers, blocked: null } : 'download'
    }
    if (opened === 'skip') continue
    if (typeof opened === 'object' && 'blocked' in opened) return { writers, blocked: opened.blocked }
    writers.push(opened)
  }
  return { writers, blocked: null }
}

/** Ask for one file and open it for writing in the same turn the prompt is accepted. */
async function openExportWriter(
  projectName: string,
  format: Format,
): Promise<ExportWriter | 'skip' | 'download' | { blocked: string }> {
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  if (typeof picker !== 'function' || !pickerCanWrite()) return 'download'
  try {
    const handle = await picker({
      suggestedName: fileNameFor(projectName, format),
      types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
    })
    let writable: FileSystemWritableFileStream
    try {
      writable = await handle.createWritable()
    } catch (e) {
      const name = (e as DOMException).name
      if (name === 'SecurityError' || name === 'NotAllowedError') {
        // The prompt can succeed in browsers that still refuse the write.
        // Drop the empty file it created and save by download instead.
        await (handle as FileSystemFileHandle & { remove?: () => Promise<void> }).remove?.().catch(() => {})
        return 'download'
      }
      throw e
    }
    let settled = false
    return {
      format,
      write: async (blob) => {
        settled = true
        await writable.write(blob)
        await writable.close()
      },
      cancel: async () => {
        if (settled) return
        settled = true
        await writable.abort()
      },
    }
  } catch (e) {
    const name = (e as DOMException).name
    if (name === 'AbortError') return 'skip'
    if (name === 'SecurityError' || name === 'NotAllowedError') {
      return { blocked: (e as Error).message || 'Could not ask where to save this video' }
    }
    throw e
  }
}

/** Save from a click, so the prompt and the write share the user's permission. */
export async function saveVideoFile(blob: Blob, fileName: string): Promise<void> {
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  if (typeof picker !== 'function' || !pickerCanWrite()) {
    downloadBlob(blob, fileName)
    return
  }
  try {
    const handle = await picker({
      suggestedName: fileName,
      types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
    })
    const writable = await handle.createWritable()
    await writable.write(blob)
    await writable.close()
  } catch (e) {
    const name = (e as DOMException).name
    if (name === 'AbortError') throw e
    downloadBlob(blob, fileName)
  }
}
