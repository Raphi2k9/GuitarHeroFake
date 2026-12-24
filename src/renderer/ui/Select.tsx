import type { KeyboardEvent } from 'react'

export interface SelectOption<T extends string> { value: T; label: string; disabled?: boolean }

/** Links/rechts wechselt den Wert, Enter oder Leertaste öffnet die Auswahl. */
export function Select<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly SelectOption<T>[]; value: T; onChange: (value: T) => void
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLSelectElement>) => {
    if (event.currentTarget.matches(':open')) return
    if (event.key === 'Enter') {
      event.preventDefault()
      event.currentTarget.showPicker()
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const enabled = options.filter((option) => !option.disabled || option.value === value)
    const next = enabled[enabled.findIndex((option) => option.value === value) + (event.key === 'ArrowLeft' ? -1 : 1)]
    if (next) onChange(next.value)
  }
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onKeyDown={onKeyDown} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>
        ))}
      </select>
    </label>
  )
}
