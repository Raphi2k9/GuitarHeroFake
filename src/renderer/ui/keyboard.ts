const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]'

function focusables(): HTMLElement[] {
  const root = [...document.querySelectorAll('dialog:modal')].at(-1) ?? document
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.checkVisibility({ visibilityProperty: true }))
}

/** Damit die Tastatur nach einem Screenwechsel sofort funktioniert. */
export function focusFirst(): void {
  if (document.activeElement === document.body) focusables()[0]?.focus()
}

/** Escape gehört zuerst einem offenen Dialog oder einer offenen Auswahl. */
export const isBackKey = (event: KeyboardEvent): boolean =>
  event.key === 'Escape' && !event.defaultPrevented && !event.repeat && !document.querySelector('dialog:modal, select:open')

/** Pfeiltasten springen zwischen allen Bedienelementen. Links und rechts bleiben in Textfeldern und Reglern beim Element. */
export function moveFocus(event: KeyboardEvent): void {
  const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]
  if (!step || event.defaultPrevented || event.isComposing) return
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
  const { activeElement } = document
  if (activeElement?.closest('textarea, input[type=radio], select:open')) return
  const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
  if (horizontal && activeElement?.matches('input:not([type=checkbox])')) return

  const elements = focusables()
  if (elements.length === 0) return
  const index = elements.findIndex((element) => element === activeElement)
  const next = index < 0 ? (step > 0 ? 0 : elements.length - 1) : (index + step + elements.length) % elements.length
  elements[next]!.focus()
  event.preventDefault()
}
