import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import type { PreparedLogo } from '../lib/logo'
import { renderFrame, rollArrowSeed } from '../lib/render'
import { LOOP_SECONDS, type Format, type Settings } from '../lib/types'

const PADDING = 48

/**
 * Live preview of the loop at the chosen format. Owns playback state so the
 * sidebar doesn't re-render every frame.
 */
export function Stage({
  settings,
  logo,
  format,
  arrange = 0,
  onDropFile,
  children,
  corner,
}: {
  settings: Settings
  logo: PreparedLogo | null
  format: Format
  /** Bump to pick a new Shapes arrangement immediately. */
  arrange?: number
  onDropFile: (file: File) => void
  children?: ReactNode
  /** Top-right control, kept clear of the centred format tabs. */
  corner?: ReactNode
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const tipPoint = useRef({ x: 0, y: 0 })
  const tipTimer = useRef<number | null>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [playing, setPlaying] = useState(true)
  const [time, setTime] = useState(0)
  const [dragOver, setDragOver] = useState(false)

  // Latest values for the animation loop without restarting it.
  const live = useRef({ settings, logo, format, time: 0, playing: true, seed: rollArrowSeed() })
  live.current.settings = settings
  live.current.logo = logo
  live.current.format = format
  live.current.playing = playing

  useEffect(() => {
    if (settings.style === 'arrows') live.current.seed = rollArrowSeed()
  }, [settings.style, arrange])

  useLayoutEffect(() => {
    const el = wrapRef.current!
    const ro = new ResizeObserver(([entry]) => {
      setBox({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fit the frame into the available space.
  const availW = Math.max(0, box.w - PADDING * 2)
  const availH = Math.max(0, box.h - PADDING * 2 - 64)
  const fit = Math.min(availW / format.width, availH / format.height)
  const cssW = Math.floor(format.width * fit)
  const cssH = Math.floor(format.height * fit)

  const draw = () => {
    const canvas = canvasRef.current
    if (!canvas || !cssW || !cssH) return
    const dpr = window.devicePixelRatio || 1
    const pw = Math.round(cssW * dpr)
    const ph = Math.round(cssH * dpr)
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    const ctx = canvas.getContext('2d')!
    const { settings, logo, format, time, seed } = live.current
    const scale = pw / format.width
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    renderFrame(ctx, format.width, format.height, time / LOOP_SECONDS, settings, logo, seed)
  }

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastReported = -1
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      if (live.current.playing) {
        const prev = live.current.time
        live.current.time = (prev + dt) % LOOP_SECONDS
        // Arrows are off screen at the join, so a new arrangement does not pop.
        if (live.current.settings.style === 'arrows' && live.current.time < prev) {
          live.current.seed = rollArrowSeed()
        }
      }
      draw()
      const rounded = Math.round(live.current.time * 20) / 20
      if (rounded !== lastReported) {
        lastReported = rounded
        setTime(live.current.time)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cssW, cssH])

  const placePreviewTip = () => {
    const tip = tipRef.current
    if (!tip) return
    const { x: cursorX, y: cursorY } = tipPoint.current
    const width = tip.offsetWidth
    const height = tip.offsetHeight
    let x = cursorX + 12
    let y = cursorY + 16
    if (x + width > window.innerWidth - 8) x = cursorX - width - 12
    if (y + height > window.innerHeight - 8) y = cursorY - height - 12
    tip.style.transform = `translate(${x}px, ${y}px)`
  }

  const showPreviewTip = (e: ReactMouseEvent) => {
    tipPoint.current = { x: e.clientX, y: e.clientY }
    const tip = tipRef.current
    if (!tip) return
    if (tip.classList.contains('visible')) {
      placePreviewTip()
      return
    }
    if (tipTimer.current != null) return
    tipTimer.current = window.setTimeout(() => {
      tipTimer.current = null
      tip.classList.add('visible')
      placePreviewTip()
    }, 350)
  }

  const hidePreviewTip = () => {
    if (tipTimer.current != null) {
      window.clearTimeout(tipTimer.current)
      tipTimer.current = null
    }
    tipRef.current?.classList.remove('visible')
  }

  useEffect(() => {
    return () => {
      if (tipTimer.current != null) window.clearTimeout(tipTimer.current)
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.code !== 'Space' || /INPUT|TEXTAREA|SELECT|BUTTON/.test(target.tagName)) return
      e.preventDefault()
      setPlaying((p) => !p)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="stage">
      <div className="stage-nav">
        <div className="stage-nav-center">{children}</div>
        {corner}
      </div>
      <div
        ref={wrapRef}
        className={`stage-canvas-wrap ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          const file = e.dataTransfer.files[0]
          if (file) onDropFile(file)
        }}
      >
        <div className="stage-frame-wrap" style={{ width: cssW, height: cssH }}>
        <div
          className="stage-frame"
          style={{ width: cssW, height: cssH }}
          onMouseOver={showPreviewTip}
          onMouseMove={showPreviewTip}
          onMouseLeave={hidePreviewTip}
        >
          <div className="stage-caption">
            {format.label} · {format.width} × {format.height}
          </div>
          <canvas ref={canvasRef} style={{ width: cssW, height: cssH }} aria-label="Preview only" />
          <div ref={tipRef} className="stage-tip" role="tooltip">
            Preview only
          </div>
          {!logo && (
            <div className="stage-placeholder">
              <strong>Drop a logo here</strong>
              <span>SVG or PNG with a transparent background works best</span>
            </div>
          )}
        </div>
        <div className="transport">
        <button className="button transport-play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <input
          className="transport-scrub"
          type="range"
          min={0}
          max={LOOP_SECONDS}
          step={1 / 30}
          value={time}
          style={{ ['--fill' as string]: `${(time / LOOP_SECONDS) * 100}%` }}
          onChange={(e) => {
            setPlaying(false)
            live.current.time = Number(e.target.value)
            setTime(live.current.time)
          }}
          aria-label="Timeline"
        />
        <span className="transport-time">
          <span>{time.toFixed(1)}</span>
          <span className="transport-time-sep"> / </span>
          <span>{LOOP_SECONDS.toFixed(1)}</span>
        </span>
        </div>
        </div>
      </div>
    </div>
  )
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M4.2 2.4v9.2l7.6-4.6-7.6-4.6z" fill="currentColor" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M3.2 2.4h2.6v9.2H3.2V2.4zm5 0h2.6v9.2H8.2V2.4z" fill="currentColor" />
    </svg>
  )
}
