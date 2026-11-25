import { useCallback, useEffect, useMemo, useState, type PointerEvent } from 'react'
import { useElementSize } from '@mantine/hooks'
import { api, shiftDate } from '../store'
import { formatDate, formatNumber } from '../dates'
import type { WeightPoint } from '../domain'

const periods = [
  [30, '30 дней'],
  [90, '90 дней'],
  [365, 'Год'],
  [0, 'Всё время'],
] as const

export function WeightHistory({ to, revision }: { to: string; revision: number }) {
  const [period, setPeriod] = useState<number>(30)
  const [points, setPoints] = useState<WeightPoint[]>()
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
  const series = points?.filter((point) => point.date >= from)
  return (
    <section className="weight-history panel" aria-labelledby="weight-title">
      <div className="weight-head">
        <h2 id="weight-title">Динамика веса</h2>
        <div className="weight-periods" role="group" aria-label="Период графика">
          {periods.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === period}
              onClick={() => setPeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button className="text-action" onClick={() => setRetry((n) => n + 1)}>
            Повторить
          </button>
        </p>
      ) : !series ? (
        <p role="status">Загрузка замеров…</p>
      ) : series.length ? (
        <Plot key={period} points={series} from={from} to={to} />
      ) : (
        <p className="empty">За этот период замеров веса нет.</p>
      )}
    </section>
  )
}

function Plot({ points, from, to }: { points: WeightPoint[]; from: string; to: string }) {
  const { ref, width } = useElementSize()
  const [chosen, setChosen] = useState<string>()
  const found = points.findIndex((point) => point.date === chosen)
  const index = found < 0 ? points.length - 1 : found
  const selected = points[index]
  const left = 52,
    right = Math.max(left + 1, width - 10),
    top = 10,
    bottom = 155
  const start = Date.parse(from),
    end = Date.parse(to)
  const x = useCallback(
    (date: string) =>
      end === start
        ? (left + right) / 2
        : left + ((Date.parse(date) - start) / (end - start)) * (right - left),
    [start, end, right],
  )
  const { y, ticks, line } = useMemo(() => {
    let low = points[0].weight,
      high = low
    for (const point of points) {
      low = Math.min(low, point.weight)
      high = Math.max(high, point.weight)
    }
    const roughStep = Math.max(high - low, 1) / 3
    const power = 10 ** Math.floor(Math.log10(roughStep))
    const step = ([1, 2, 5, 10].find((n) => n * power >= roughStep) ?? 10) * power
    const min = Math.max(0, Math.floor((low - step / 4) / step) * step)
    const max = Math.ceil((high + step / 4) / step) * step
    const y = (weight: number) => bottom - ((weight - min) / (max - min)) * (bottom - top)
    const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step)
    const line = points.map((p) => x(p.date) + ',' + y(p.weight)).join(' ')
    return { y, ticks, line }
  }, [points, x])
  const labels = from === to ? [to] : [from, to]
  if (width >= 500 && end - start >= 7 * 86400000)
    labels.splice(1, 0, new Date((start + end) / 2).toISOString().slice(0, 10))
  function pointAt(event: PointerEvent<SVGSVGElement>) {
    const pixel = event.clientX - event.currentTarget.getBoundingClientRect().left
    let lo = 0,
      hi = points.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (pixel > (x(points[mid].date) + x(points[mid + 1].date)) / 2) lo = mid + 1
      else hi = mid
    }
    setChosen(points[lo].date)
  }
  return (
    <div ref={ref}>
      <div className="weight-reading">
        <strong>{formatNumber(selected.weight)} кг</strong>
        <time dateTime={selected.date}>{formatDate(selected.date)}</time>
      </div>
      {width > 0 && (
        <svg
          className="weight-plot"
          width="100%"
          height="188"
          viewBox={`0 0 ${width} 188`}
          role="slider"
          tabIndex={0}
          aria-label="Замеры веса по датам"
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={index + 1}
          aria-valuetext={formatDate(selected.date) + ', ' + formatNumber(selected.weight) + ' кг'}
          onPointerDown={pointAt}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons) pointAt(e)
          }}
          onKeyDown={(e) => {
            let i = index
            if (e.key === 'Home') i = 0
            else if (e.key === 'End') i = points.length - 1
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') i--
            else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') i++
            else return
            e.preventDefault()
            setChosen(points[Math.max(0, Math.min(i, points.length - 1))].date)
          }}
        >
          {ticks.map((value) => (
            <g key={value}>
              <line className="weight-grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />
              <text x={left - 8} y={y(value) + 4} textAnchor="end">
                {formatNumber(value)}
              </text>
            </g>
          ))}
          {labels.map((date, i) => (
            <text
              key={date}
              x={x(date)}
              y={182}
              textAnchor={
                labels.length > 1 && i === 0
                  ? 'start'
                  : labels.length > 1 && i === labels.length - 1
                    ? 'end'
                    : 'middle'
              }
            >
              {formatDate(date, from.slice(0, 4) === to.slice(0, 4))}
            </text>
          ))}
          <line className="weight-guide" x1={x(selected.date)} x2={x(selected.date)} y1={top} y2={bottom} />
          <polyline className="weight-line" points={line} />
          {points.length <= 32 &&
            points.map((point) => (
              <circle key={point.date} cx={x(point.date)} cy={y(point.weight)} r="2.4" />
            ))}
          <circle className="weight-dot" cx={x(selected.date)} cy={y(selected.weight)} r="5" />
        </svg>
      )}
    </div>
  )
}
