import type { CSSProperties } from 'react'

export function Slider({ label, value, min, max, step = 1, format = String, onChange }: {
  label: string; value: number; min: number; max: number; step?: number
  format?: (value: number) => string; onChange: (value: number) => void
}) {
  const fill = { '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties
  return (
    <label className="field">
      <span>{label}<output>{format(value)}</output></span>
      <input
        type="range" value={value} min={min} max={max} step={step} style={fill}
        aria-label={label} aria-valuetext={format(value)} onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </label>
  )
}
