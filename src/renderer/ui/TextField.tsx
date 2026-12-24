import { useId, type ComponentProps } from 'react'

export function TextField({ label, error, onChange, ...props }: Omit<ComponentProps<'input'>, 'onChange'> & {
  label: string; value: string; error?: string; onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text" spellCheck={false} autoComplete="off" {...props}
        aria-label={label} aria-invalid={!!error} aria-describedby={error && id} onChange={(event) => onChange(event.target.value)}
      />
      {error && <span id={id} className="error">{error}</span>}
    </label>
  )
}
