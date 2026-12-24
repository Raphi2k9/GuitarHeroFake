import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

/** Offen, solange gerendert: `{open && <Dialog …>}`. Escape ruft onClose auf. Den ungefährlichen Knopf zuerst, er bekommt den Fokus. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close() // gibt den Fokus an das vorherige Element zurück
  }, [])
  return (
    <dialog
      ref={ref} className="panel" aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  )
}
