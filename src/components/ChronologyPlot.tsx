import { memo, useId, useLayoutEffect, useRef } from 'react'
import { formatNumber } from '../dates'
import type { Period } from '../domain'
import { smoothLine } from './chartGeometry'
import { dayNumber, scaleIndex, scaleStart, type ChronologyScale } from './chronologyData'

export type TimelineSlot = {
  index: number
  label: string
  caption: string
  mass?: { value: number }
  workouts: number
  nutrition: number
  other: boolean
}

const markerPadding = 8

export const ChronologyPlot = memo(function ChronologyPlot({ slots, step, offset, scale, selected, programs, stages, lastDay, moving }: {
  slots: TimelineSlot[]
  step: number
  offset: number
  scale: ChronologyScale
  selected: number
  programs: Period[]
  stages: Period[]
  lastDay: number
  moving: boolean
}) {
  const gradient = useId()
  const width = slots.length * step
  const svgWidth = width + 2 * markerPadding
  const firstIndex = slots[0].index
  const x = (index: number) => (index - firstIndex + 0.5) * step
  const periodX = (day: number, withinDay = 0) => {
    const index = scaleIndex(scale, day)
    const from = scaleStart(scale, index)
    const duration = scaleStart(scale, index + 1) - from
    return (index - firstIndex + (day - from + withinDay) / duration) * step
  }
  const weights = slots.flatMap(({ index, mass }) => mass ? [{ index, ...mass }] : [])
  const values = weights.map(({ value }) => value)
  const minValue = Math.floor(Math.min(...values)) - 1
  const maxValue = Math.ceil(Math.max(...values)) + 1
  const settled = useRef<{ scale: ChronologyScale; min: number; max: number } | null>(null)
  const frozen = moving && settled.current?.scale === scale ? settled.current : null
  const min = frozen?.min ?? minValue
  const max = frozen?.max ?? maxValue
  useLayoutEffect(() => {
    if (!moving && Number.isFinite(minValue)) settled.current = { scale, min: minValue, max: maxValue }
  }, [moving, scale, minValue, maxValue])
  const samples = weights.map((sample) => ({
    ...sample, x: x(sample.index), y: 91 - 57 * Math.max(0, Math.min(1, (sample.value - min) / (max - min))),
  }))
  const line = smoothLine(samples)

  const periodLine = (periods: Period[], kind: 'program' | 'stage', y: number) => {
    const spans = periods.flatMap((period) => {
      const start = dayNumber(period.start)
      if (start > lastDay) return []
      const end = period.end ? Math.min(dayNumber(period.end) - Number(Boolean(period.endExclusive)), lastDay) : lastDay
      if (end < start) return []
      const left = Math.max(periodX(start), 0)
      const right = Math.min(periodX(end + 1), width)
      if (left >= right) return []
      return [{ date: period.start, left, right, marker: periodX(start, 0.5) }]
    })
    const connected: { left: number; right: number }[] = []
    for (const { left, right, marker } of spans.sort((a, b) => a.left - b.left)) {
      const tail = connected.at(-1)
      if (tail && left <= tail.right) tail.right = Math.max(tail.right, right)
      else connected.push({ left: scale === 'day' ? left : Math.max(left, marker), right })
    }
    return (
      <g className="chronology-period-line" data-kind={kind} transform={`translate(0 ${y})`}>
        {connected.map(({ left, right }) => (
          <path key={left} className="chronology-period-span" d={`M ${left} 0 H ${right}`} />
        ))}
        {spans.map(({ date, marker }) => marker >= 0 && marker < width && (
          <g key={date} className="chronology-period-change" data-period-start={date} transform={`translate(${marker} 0)`}>
            {kind === 'program'
              ? <path d="M 0 -5 V 5" />
              : <path d="M 0 -4.5 L 4.5 0 L 0 4.5 L -4.5 0 Z" />}
          </g>
        ))}
      </g>
    )
  }

  return (
    <svg className="chronology-plot" aria-hidden="true" style={{ left: offset - markerPadding }}
      width={svgWidth} height="236" viewBox={`-${markerPadding} 0 ${svgWidth} 236`}>
      <defs>
        <linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor="var(--chart-primary)" stopOpacity=".14" />
          <stop offset="1" stopColor="var(--chart-primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="chronology-guides" d={slots.map(({ index }) => index === selected ? '' :
        `M ${x(index)} 26 V 117 M ${x(index)} 170 V 205`).join(' ')} />
      {samples.length > 1 && <>
        <path d={`${line} L ${samples.at(-1)!.x} 104 H ${samples[0].x} Z`} fill={`url(#${gradient})`} />
        <path className="chronology-mass-line" d={line} />
      </>}
      {samples.map((sample) => (
        <circle key={sample.index} className="chronology-mass-point" data-slot-index={sample.index}
          cx={sample.x} cy={sample.y} r={sample.index === selected ? 4.75 : 3.25} />
      ))}
      {samples.map(({ index, x, y, value }) => (
        <text key={index} className="chronology-mass-value" textAnchor="middle" x={x} y={y - 11}>
          {formatNumber(value)}
        </text>
      ))}
      {slots.map(({ index, workouts, nutrition, other }) => (
        <g key={index} transform={`translate(${x(index)} 0)`}>
          {workouts > 0 && <rect className="chronology-workout-mark" x="-7" y="173" width="14" height="4" rx="2" />}
          {nutrition > 0 && <rect className="chronology-nutrition-mark" x="-2.5" y="185" width="5" height="5" rx="1" />}
          {other && <circle className="chronology-other-mark" cx="0" cy="200" r="2.5" />}
        </g>
      ))}
      {periodLine(programs, 'program', 212)}
      {periodLine(stages, 'stage', 227)}
    </svg>
  )
})
