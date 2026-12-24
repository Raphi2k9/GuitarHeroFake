import { useId, type ReactNode } from 'react'

export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className="panel" aria-labelledby={title && id}>
      {title && <h2 id={id}>{title}</h2>}
      {children}
    </section>
  )
}
