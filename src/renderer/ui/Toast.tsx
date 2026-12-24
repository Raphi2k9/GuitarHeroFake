import { useEffect, useRef, useSyncExternalStore } from 'react'

interface Toast { id: number; text: string; kind: 'info' | 'error' }

const VISIBLE_MS = { info: 4000, error: 8000 }
let toasts: Toast[] = []
let nextId = 0
const listeners = new Set<() => void>()

function update(next: Toast[]): void {
  toasts = next
  for (const listener of listeners) listener()
}

/** Kurze Meldung am unteren Rand, von überall aufrufbar. `text` ist schon übersetzt. */
export function showToast(text: string, kind: Toast['kind'] = 'info'): void {
  const toast = { id: nextId++, text, kind }
  update([...toasts, toast])
  setTimeout(() => update(toasts.filter((other) => other !== toast)), VISIBLE_MS[kind])
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Einmal in App. */
export function Toaster() {
  const current = useSyncExternalStore(subscribe, () => toasts)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Neu einblenden, damit Meldungen auch über einem offenen Dialog liegen.
    ref.current!.hidePopover()
    if (current.length > 0) ref.current!.showPopover()
  }, [current])
  return (
    <div ref={ref} className="toasts" popover="manual" role="status">
      {current.map(({ id, text, kind }) => <p key={id} className={kind}>{text}</p>)}
    </div>
  )
}
