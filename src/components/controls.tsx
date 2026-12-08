import type { ReactNode } from 'react'
import { SHAPE_ICON_PATH } from '../lib/penToolbar'
import { SHAPE_PALETTE, type ShapeColor, type ShapeKind } from '../lib/types'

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

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
  disabled?: boolean
  label?: string
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-label={o.label}
          aria-checked={value === o.value}
          className={value === o.value ? 'active' : ''}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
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
