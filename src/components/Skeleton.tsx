import type { ReactNode } from 'react'

export function SkeletonBlock({ width, height }: { width?: number | string; height: number }) {
  return <span className="skeleton-block" aria-hidden="true" style={{ inlineSize: width, blockSize: height }} />
}

export function LoadingRegion({ label, className, children }: {
  label: string
  className?: string
  children: ReactNode
}) {
  return <div role="status" aria-label={label} className={className}>{children}</div>
}
