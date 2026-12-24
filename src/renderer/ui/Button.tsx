import type { ComponentProps } from 'react'

/** `primary` höchstens einmal pro Screen. Soll ein gesperrter Knopf erklären, warum: `aria-disabled` statt `disabled`, dann bleibt er erreichbar. */
export function Button({ primary, className = '', ...props }: ComponentProps<'button'> & { primary?: boolean }) {
  return <button type="button" {...props} className={`button ${primary ? 'primary' : ''} ${className}`} />
}
