import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

const PAGE = 10

/** Welcher Eintrag nach dieser Taste gewählt ist, undefined = die Taste gehört nicht zur Liste. */
export function listTarget(key: string, index: number, count: number): number | undefined {
  const last = count - 1
  const target = {
    ArrowUp: index - 1, ArrowDown: index + 1, PageUp: index - PAGE, PageDown: index + PAGE, Home: 0, End: last,
  }[key]
  return target === undefined || count === 0 ? undefined : Math.min(Math.max(target, 0), last)
}

/** Auswahlliste. Alle Zeilen müssen gleich hoch sein. Am Ende der Liste springt der Pfeil zum nächsten Bedienelement. */
export function List<T extends { id: string }>({ label, items, selectedId, onSelect, onActivate, renderItem }: {
  label: string; items: readonly T[]; selectedId: string | null
  onSelect: (item: T) => void
  /** Enter oder Doppelklick */
  onActivate?: (item: T) => void
  renderItem: (item: T) => ReactNode
}) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const index = items.findIndex((item) => item.id === selectedId)
  useEffect(() => { box.current?.children[index]?.scrollIntoView({ block: 'nearest' }) }, [index])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
    const current = items[index]
    if (event.key === 'Enter' && current && !event.repeat) onActivate?.(current)
    const target = listTarget(event.key, index, items.length)
    // Nur ein neuer Tastendruck verlässt die Liste, nicht das Gedrückthalten.
    if (target === undefined || (target === index && !event.repeat)) return
    event.preventDefault()
    if (target !== index) onSelect(items[target]!)
  }
  return (
    <div
      ref={box} className="list" role="listbox" tabIndex={0} aria-label={label}
      aria-activedescendant={index < 0 ? undefined : `${id}${index}`} onKeyDown={onKeyDown}
    >
      {items.map((item, i) => (
        <div
          key={item.id} id={`${id}${i}`} role="option" aria-selected={i === index}
          onClick={() => onSelect(item)} onDoubleClick={() => onActivate?.(item)}
        >
          {renderItem(item)}
        </div>
      ))}
    </div>
  )
}
