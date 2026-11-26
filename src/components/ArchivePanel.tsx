import type { ReactNode } from 'react'

export function ArchivePanel({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <details className="panel archive-panel">
      <summary>{title} · {count}</summary>
      {children}
    </details>
  )
}
