import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { SHAPE_ICON_PATH } from '../lib/penToolbar'
import { SHAPE_PALETTE, type ShapeColor, type ShapeKind, type WallMotion } from '../lib/types'

export function Section({
  title,
  children,
  aside,
  lead,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
  lead?: ReactNode
}) {
  return (
    <section className="section">
      {lead}
      <div className="section-header">
        <h3>{title}</h3>
        {aside}
      </div>
      <div className="section-body">{children}</div>
    </section>
  )
}

export function Field({ label, children, hint }: { label?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="field">
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

/** Sliding highlight shared by every segmented toggle. */
export function SegmentedTrack({
  active,
  className,
  role,
  label,
  children,
}: {
  active: string
  className?: string
  role?: string
  label?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState({ x: 0, y: 0, w: 0, h: 0 })
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const measure = () => {
      const button = root.querySelector<HTMLElement>(':scope > .active')
      if (!button) return
      const track = root.getBoundingClientRect()
      const box = button.getBoundingClientRect()
      setThumb({ x: box.left - track.left, y: box.top - track.top, w: box.width, h: box.height })
    }
    measure()
    const frame = requestAnimationFrame(() => setReady(true))
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [active])

  return (
    <div ref={ref} className={className} role={role} aria-label={label}>
      <span
        className={`segmented-thumb${ready ? ' ready' : ''}`}
        style={{ width: thumb.w, height: thumb.h, transform: `translate(${thumb.x}px, ${thumb.y}px)` }}
      />
      {children}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
  tooltips,
}: {
  value: T
  options: { value: T; label: string; icon?: ReactNode; style?: CSSProperties }[]
  onChange: (v: T) => void
  disabled?: boolean
  label?: string
  tooltips?: boolean
}) {
  return (
    <SegmentedTrack className="segmented" role="radiogroup" label={label} active={value}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-label={o.label}
          aria-checked={value === o.value}
          className={value === o.value ? 'active' : ''}
          disabled={disabled}
          style={o.style}
          data-tooltip={tooltips ? o.label : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.icon ?? o.label}
        </button>
      ))}
    </SegmentedTrack>
  )
}

const DIRECTION_STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

/** Centre is the inward arrows. Diagonal is the corner arrow. Horizontal is the row. */
export function DirectionIcon({ direction }: { direction: WallMotion }) {
  return (
    <svg className="shape-icon" viewBox="0 0 24 24" aria-hidden="true">
      {direction === 'centre' ? (
        <>
          <path d="M13.75 3.75V10.25M13.75 10.25H20.25M13.75 10.25L20.25 3.75" {...DIRECTION_STROKE} />
          <path d="M10.25 20.25V13.75M10.25 13.75H3.75M10.25 13.75L3.75 20.25" {...DIRECTION_STROKE} />
        </>
      ) : direction === 'diagonal' ? (
        <path d="M18.25 15.25V5.75M18.25 5.75H8.75M18.25 5.75L6 18" {...DIRECTION_STROKE} />
      ) : (
        <>
          <path d="M14 5.75L20.25 12L14 18.25" {...DIRECTION_STROKE} />
          <path d="M19.5 12H3.75" {...DIRECTION_STROKE} />
        </>
      )}
    </svg>
  )
}

export function ShapeIcon({ shape }: { shape: ShapeKind }) {
  return (
    <svg className="shape-icon" viewBox="0 0 30 30" aria-hidden="true">
      <path
        d={SHAPE_ICON_PATH[shape]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ColorPalette({ value, onChange }: { value: ShapeColor; onChange: (color: ShapeColor) => void }) {
  return (
    <div className="color-palette" role="radiogroup" aria-label="Colour">
      {SHAPE_PALETTE.map((color) => (
        <button
          key={color.id}
          type="button"
          role="radio"
          aria-checked={value === color.id}
          aria-label={color.label}
          className={value === color.id ? 'active' : ''}
          onClick={() => onChange(color.id)}
        >
          <span className="color-palette-hit">
            <span className="color-palette-swatch" style={{ background: color.hex }} />
          </span>
        </button>
      ))}
    </div>
  )
}

export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
  disabled,
  labels,
  label,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  format?: (v: number) => string
  disabled?: boolean
  labels?: [string, string]
  label?: string
}) {
  return (
    <div className={`slider ${disabled ? 'disabled' : ''}`}>
      <div className="slider-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          style={{ ['--fill' as string]: `${((value - min) / (max - min)) * 100}%` }}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {format && <span className="slider-value">{format(value)}</span>}
      </div>
      {labels && (
        <div className="slider-labels">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
        </div>
      )}
    </div>
  )
}
