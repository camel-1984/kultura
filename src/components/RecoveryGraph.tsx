import { useState, type PointerEvent } from 'react'
import { useElementSize } from '@mantine/hooks'
import { formatNumber } from '../dates'
import { chartFrame, chartKeyIndex, smoothLine, valueScale } from './chartGeometry'

export type RecoveryPoint = { key: string; label: string; description: string; value: number | null }

export function RecoveryGraph({ label, points, unit, daily }: {
  label: string
  points: RecoveryPoint[]
  unit: string
  daily: boolean
}) {
  const { ref, width } = useElementSize()
  const [chosen, setChosen] = useState<string>()
  const recorded = points.flatMap((point, index) => point.value === null ? [] : [{ ...point, index, value: point.value }])
  const selectedIndex = recorded.findIndex((p) => p.key === chosen)
  const activeIndex = selectedIndex < 0 ? recorded.length - 1 : selectedIndex
  const active = recorded[activeIndex]
  if (!active) return <div className="panel recovery-graph"><h3>{label}</h3><p className="empty">Нет записей</p></div>

  const left = unit === 'шт' ? 62 : 39
  const right = Math.max(left + 1, width - 16)
  const { top, bottom, height } = chartFrame
  const column = (right - left) / (daily ? Math.max(1, points.length - 1) : points.length)
  const x = (index: number) => left + column * (index + (daily ? 0 : 0.5))
  const { y, ticks } = valueScale(recorded.map((p) => p.value), unit === 'ч' ? 0.5 : 500, !daily)
  const dateLabels = points.flatMap((p, index) => {
    const last = points.length - 1
    const interval = width < 440 ? 7 : width < 820 ? 5 : 3
    const visible = daily
      ? index === 0 || index === last || (index % interval === 0 && last - index >= 2)
      : width >= 460 || index === last || (index < last - 1 && index % 2 === 0)
    return visible ? [{ ...p, index }] : []
  })
  const path = daily ? smoothLine(recorded.map((p) => ({ x: x(p.index), y: y(p.value) }))) : ''
  const describe = (point: typeof active) => point.description + ' · ' + formatNumber(point.value) + ' ' + unit
  function pick(event: PointerEvent<SVGSVGElement>) {
    if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return
    const rect = event.currentTarget.getBoundingClientRect()
    const pointer = event.clientX - rect.left
    const closest = recorded.reduce((a, b) => Math.abs(x(a.index) - pointer) <= Math.abs(x(b.index) - pointer) ? a : b)
    setChosen(closest.key)
  }

  return (
    <div className="panel recovery-graph">
      <h3>{label}</h3>
      <p className="muted recovery-reading">{active.description} · <strong>{formatNumber(active.value)} {unit}</strong></p>
      <div ref={ref} className="recovery-plot">
        {width > 0 && (
          <svg className="series-svg" width="100%" height={height} viewBox={`0 0 ${width} ${height}`}
            role={daily ? 'slider' : 'group'} aria-label={label} tabIndex={daily ? 0 : undefined}
            aria-valuemin={daily ? 1 : undefined} aria-valuemax={daily ? recorded.length : undefined}
            aria-valuenow={daily ? activeIndex + 1 : undefined} aria-valuetext={daily ? describe(active) : undefined}
            onPointerDown={daily ? pick : undefined} onPointerMove={daily ? pick : undefined}
            onKeyDown={daily ? (event) => {
              const next = chartKeyIndex(event.key, activeIndex, recorded.length)
              if (next === undefined) return
              event.preventDefault()
              setChosen(recorded[next].key)
            } : undefined}>
            <g aria-hidden="true">
              {ticks.map((value) => (
                <g key={value}>
                  <line className="chart-grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />
                  <text x={left - 8} y={y(value) + 4} textAnchor="end">{formatNumber(value)}</text>
                </g>
              ))}
              <line className="chart-axis" x1={left} x2={left} y1={top} y2={bottom} />
              {dateLabels.map((p) => (
                <g key={p.key}>
                  {daily && <line className="chart-date-grid" x1={x(p.index)} x2={x(p.index)} y1={top} y2={bottom} />}
                  <text x={x(p.index)} y={bottom + 20} textAnchor="middle">{p.label}</text>
                </g>
              ))}
            </g>
            {daily ? (
              <g aria-hidden="true">
                <line className="chart-selection" x1={x(active.index)} x2={x(active.index)} y1={top} y2={bottom} />
                <path className="chart-line" d={path} />
                {recorded.map((p) => (
                  <circle key={p.key} className="chart-point" data-active={p.key === active.key}
                    cx={x(p.index)} cy={y(p.value)} r={p.key === active.key ? 6 : 3.5} />
                ))}
              </g>
            ) : recorded.map((p) => {
              const barWidth = Math.min(38, Math.max(2, column - 5))
              const barHeight = Math.max(2, bottom - y(p.value))
              return (
                <g key={p.key} className="recovery-bar" role="button" tabIndex={0}
                  aria-pressed={p.key === active.key} aria-label={describe(p)} onClick={() => setChosen(p.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') setChosen(p.key)
                    if (event.key === ' ') event.preventDefault()
                  }}
                  onKeyUp={(event) => {
                    if (event.key !== ' ') return
                    event.preventDefault()
                    setChosen(p.key)
                  }}>
                  <title>{describe(p)}</title>
                  <rect className="recovery-bar-target" x={x(p.index) - column / 2} y={top} width={column} height={bottom - top} />
                  <rect className="recovery-bar-fill" x={x(p.index) - barWidth / 2} y={bottom - barHeight}
                    width={barWidth} height={barHeight} rx={2} />
                </g>
              )
            })}
          </svg>
        )}
      </div>
    </div>
  )
}
