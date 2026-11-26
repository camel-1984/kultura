import { useCallback, useEffect, useMemo, useState, type PointerEvent } from 'react'
import { useElementSize } from '@mantine/hooks'
import { api, shiftDate } from '../store'
import { formatDate, formatNumber } from '../dates'
import type { WeightPoint } from '../domain'
import { chartFrame, chartKeyIndex, smoothLine, valueScale } from './chartGeometry'
import { historyPeriods } from './historyPeriods'
import { dayNumber, dayString } from '../../shared/calendar'

export function WeightHistory({ to, revision }: { to: string; revision: number }) {
  const [period, setPeriod] = useState<number>(7)
  const [points, setPoints] = useState<WeightPoint[]>()
  const [chosen, setChosen] = useState<string>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setError('')
    api<WeightPoint[]>('weight-history?to=' + to)
      .then((result) => {
        if (active) setPoints(result)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [to, revision, retry])
  const from = period ? shiftDate(to, 1 - period) : (points?.[0]?.date ?? to)
  const series = useMemo(() => points?.filter((point) => point.date >= from), [points, from])
  const reading = chosen ? series?.find((point) => point.date === chosen) : undefined
  return (
    <section className="weight-history panel" aria-labelledby="weight-title">
      <div className="weight-head">
        <div className="weight-heading">
          <h2 id="weight-title">Динамика массы</h2>
          <span className="weight-reading-slot" aria-hidden="true">
            {reading && <span className="weight-reading">
              {formatNumber(reading.weight)} кг · {formatDate(reading.date, true)}
            </span>}
          </span>
        </div>
        <div className="history-periods" role="group" aria-label="Период графика">
          {historyPeriods.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === period}
              onClick={() => {
                setChosen(undefined)
                setPeriod(value)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p className="error-line weight-status" role="alert">
          {error}{' '}
          <button className="text-action" onClick={() => setRetry((n) => n + 1)}>
            Повторить
          </button>
        </p>
      ) : !series ? (
        <p className="weight-status" role="status">Загрузка замеров…</p>
      ) : series.length ? (
        <Plot points={series} from={from} to={to} chosen={chosen} onSelect={setChosen} />
      ) : (
        <p className="empty weight-status">Нет замеров</p>
      )}
    </section>
  )
}

function Plot({ points, from, to, chosen, onSelect }: {
  points: WeightPoint[]
  from: string
  to: string
  chosen?: string
  onSelect: (date: string | undefined) => void
}) {
  const { ref, width } = useElementSize()
  const found = points.findIndex((point) => point.date === chosen)
  const index = found < 0 ? points.length - 1 : found
  const selected = points[index]
  const left = 52
  const right = Math.max(left + 1, width - 16)
  const { top, bottom, height } = chartFrame
  const start = dayNumber(from)
  const end = dayNumber(to)
  const x = useCallback(
    (date: string) => end === start ? (left + right) / 2 : left + ((dayNumber(date) - start) / (end - start)) * (right - left),
    [start, end, right],
  )
  const plot = useMemo(() => {
    const scale = valueScale(points.map((point) => point.weight), 0.3)
    return { ...scale, path: smoothLine(points.map((point) => ({ x: x(point.date), y: scale.y(point.weight) }))) }
  }, [points, x])
  const { y, ticks, path } = plot
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  const days = end - start
  const intervals = Math.min(days, Math.max(1, Math.min(6, Math.floor((right - left) / (sameYear ? 96 : 145)))))
  const labels = intervals ? Array.from({ length: intervals + 1 }, (_, i) => {
    const offset = Math.round(days * i / intervals)
    return dayString(start + offset)
  }) : [to]
  function pointAt(event: PointerEvent<SVGSVGElement>) {
    const pixel = event.clientX - event.currentTarget.getBoundingClientRect().left
    let lo = 0,
      hi = points.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (pixel > (x(points[mid].date) + x(points[mid + 1].date)) / 2) lo = mid + 1
      else hi = mid
    }
    onSelect(points[lo].date)
  }
  return (
    <div ref={ref} className="weight-chart" onPointerLeave={() => onSelect(undefined)}>
      {width > 0 && (
        <svg
          className="series-svg"
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="slider"
          tabIndex={0}
          aria-label="Замеры массы по датам"
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={index + 1}
          aria-valuetext={formatDate(selected.date) + ', ' + formatNumber(selected.weight) + ' кг'}
          onPointerDown={pointAt}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons) pointAt(e)
          }}
          onKeyDown={(e) => {
            const next = chartKeyIndex(e.key, index, points.length)
            if (next === undefined) return
            e.preventDefault()
            onSelect(points[next].date)
          }}
        >
          <g aria-hidden="true">
            {ticks.map((value) => (
              <g key={value}>
                <line className="chart-grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />
                <text x={left - 8} y={y(value) + 4} textAnchor="end">{formatNumber(value)}</text>
              </g>
            ))}
            <line className="chart-axis" x1={left} x2={left} y1={top} y2={bottom} />
            {labels.map((date, i) => (
              <g key={date}>
                <line className="chart-date-grid" x1={x(date)} x2={x(date)} y1={top} y2={bottom} />
                <text x={x(date)} y={bottom + 20}
                  textAnchor={i > 0 && i === labels.length - 1 ? 'end' : i === 0 && labels.length > 1 ? 'start' : 'middle'}>
                  {formatDate(date, sameYear)}
                </text>
              </g>
            ))}
            <line className="chart-selection" x1={x(selected.date)} x2={x(selected.date)} y1={top} y2={bottom} />
            <path className="chart-line" d={path} />
            {points.map((point, pointIndex) => (
              <circle key={point.date} className="chart-point weight-dot" data-active={pointIndex === index}
                cx={x(point.date)} cy={y(point.weight)} r={pointIndex === index ? 6 : 3.5} />
            ))}
          </g>
        </svg>
      )}
    </div>
  )
}
