import type { ReactNode } from 'react'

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
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'active' : ''}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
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
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  format?: (v: number) => string
  disabled?: boolean
  labels?: [string, string]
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
