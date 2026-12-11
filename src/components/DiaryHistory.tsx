import { useEffect, useMemo, useState, type PointerEvent } from 'react'
import { useElementSize } from '@mantine/hooks'
import { api, shiftDate, useDiary } from '../store'
import { formatDate, formatNumber } from '../dates'
import type { RatingPoint, WeightPoint } from '../domain'
import { chartFrame, smoothLine, valueScale } from './chartGeometry'
import { LoadingRegion, SkeletonBlock } from './Skeleton'
import { historyPeriods } from './historyPeriods'
import { dayNumber, dayString } from '../../shared/calendar'

type HistoryKind = 'weight' | 'rating'
type HistoryPoint = { id: string; date: string; value: number }

const history = {
  weight: {
    title: 'Динамика массы',
    label: 'Замеры массы по датам',
    loading: 'Загрузка замеров',
    empty: 'Нет замеров',
    value: (value: number) => formatNumber(value) + ' кг',
    load: async (to: string) => (await api<WeightPoint[]>('weight-history?to=' + to))
      .map(({ date, weight }) => ({ id: date, date, value: weight })),
  },
  rating: {
    title: 'Динамика оценок тренировок',
    label: 'Оценки тренировок по датам',
    loading: 'Загрузка оценок',
    empty: 'Нет оценок',
    value: (value: number) => value + '/4',
    load: async (to: string) => (await api<RatingPoint[]>('rating-history?to=' + to))
      .map(({ id, date, rating }) => ({ id, date, value: rating })),
  },
}

export function DiaryHistory({ kind, to, through, revision, started }: {
  kind: HistoryKind; to: string; through: string; revision: number; started: boolean
}) {
  const config = history[kind]
  const registered = useDiary().profile?.diaryStartedOn ?? to
  const titleId = kind + '-title'
  const [period, setPeriod] = useState<number>(7)
  const [points, setPoints] = useState<HistoryPoint[]>()
  const [chosen, setChosen] = useState<string>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!started) return
    let active = true
    setError('')
    config.load(through)
      .then((points) => {
        if (active) setPoints(points)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [config, through, revision, retry, started])
  const from = period ? [registered, shiftDate(to, 1 - period)].sort().at(-1)! : registered
  const series = useMemo(() => points?.filter((point) => point.date >= from && point.date <= to), [points, from, to])
  const indexes = useMemo(() => new Map(series?.map((point, index) => [point.id, index])), [series])
  const chosenIndex = chosen ? indexes.get(chosen) : undefined
  const reading = chosenIndex === undefined ? undefined : series?.[chosenIndex]
  return (
    <section className="weight-history panel" aria-labelledby={titleId}>
      <div className="weight-head">
        <div className="weight-heading">
          <h2 id={titleId}>{config.title}</h2>
          <span className="weight-reading-slot" aria-hidden="true">
            {reading && <span className="weight-reading">
              {config.value(reading.value)} · {formatDate(reading.date, true)}
            </span>}
          </span>
        </div>
        <div className="history-periods" role="group" aria-label="Период графика">
          {historyPeriods.map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-label={label}
              aria-pressed={value === period}
              onClick={() => {
                setChosen(undefined)
                setPeriod(value)
              }}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="weight-frame">
        {error ? (
          <p className="error-line weight-status" role="alert">
            {error}{' '}
            <button className="text-action" onClick={() => setRetry((n) => n + 1)}>
              Повторить
            </button>
          </p>
        ) : !series ? (
          <LoadingRegion label={config.loading} className="weight-status">
            <SkeletonBlock height={chartFrame.height} />
          </LoadingRegion>
        ) : series.length ? (
          <Plot kind={kind} points={series} from={from} to={to} index={chosenIndex ?? series.length - 1} onSelect={setChosen} />
        ) : (
          <p className="empty weight-status">{config.empty}</p>
        )}
      </div>
    </section>
  )
}

type ScreenPoint = { x: number; y: number; id: string }

function visiblePoints(points: ScreenPoint[], width: number) {
  const bucketWidth = 6
  if (points.length <= Math.max(2, width / (bucketWidth / 2))) return points
  const visible = [points[0]]
  const append = (point: ScreenPoint) => {
    if (visible.at(-1) !== point) visible.push(point)
  }

  for (let start = 0; start < points.length;) {
    const bucket = Math.floor(points[start].x / bucketWidth)
    let low = start, high = start, end = start + 1
    while (end < points.length && Math.floor(points[end].x / bucketWidth) === bucket) {
      if (points[end].y < points[low].y) low = end
      if (points[end].y > points[high].y) high = end
      end++
    }
    append(points[Math.min(low, high)])
    append(points[Math.max(low, high)])
    start = end
  }
  append(points[points.length - 1])
  return visible
}

function Plot({ kind, points, from, to, index, onSelect }: {
  kind: HistoryKind
  points: HistoryPoint[]
  from: string
  to: string
  index: number
  onSelect: (id: string | undefined) => void
}) {
  const { ref, width } = useElementSize()
  const left = 52
  const right = Math.max(left + 1, width - 16)
  const { top, bottom, height } = chartFrame
  const plot = useMemo(() => {
    if (width === 0) return null
    const start = dayNumber(from)
    const end = dayNumber(to)
    const days = end - start
    const x = (date: string) => days === 0 ? (left + right) / 2
      : left + ((dayNumber(date) - start) / days) * (right - left)
    const { y, ticks } = kind === 'rating'
      ? { y: (value: number) => bottom - (value - 1) * (bottom - top) / 3, ticks: [1, 2, 3, 4] }
      : valueScale(points.map((point) => point.value), 0.3)
    const projected = points.map(({ id, date, value }) => ({ id, x: x(date), y: y(value) }))
    const visible = visiblePoints(projected, right - left)
    const sameYear = from.slice(0, 4) === to.slice(0, 4)
    const intervals = Math.min(days, Math.max(1, Math.min(6, Math.floor((right - left) / (sameYear ? 96 : 145)))))
    const labels = intervals ? Array.from({ length: intervals + 1 }, (_, i) =>
      dayString(start + Math.round(days * i / intervals))) : [to]
    const background = (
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
        <path className="chart-line" d={smoothLine(visible)} />
        {visible.map((point) => (
          <circle key={point.id} className="chart-point weight-dot" cx={point.x} cy={point.y} r={3.5} />
        ))}
      </g>
    )
    return { projected, background }
  }, [kind, points, from, to, width, right, top, bottom])

  if (!plot) return <div ref={ref} className="weight-chart" />

  const { projected, background } = plot
  const selected = points[index]
  const marker = projected[index]
  function pointAt(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const pixel = event.clientX - bounds.left
    let lo = 0, hi = points.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (projected[mid].x < pixel) lo = mid + 1
      else hi = mid
    }
    const nearest = lo > 0 && pixel - projected[lo - 1].x < projected[lo].x - pixel ? lo - 1 : lo
    const sameDay = points[nearest].date
    const y = event.clientY - bounds.top
    let best = nearest
    let start = nearest
    while (start > 0 && points[start - 1].date === sameDay) start--
    for (let i = start; i < points.length && points[i].date === sameDay; i++) {
      if (Math.abs(projected[i].y - y) < Math.abs(projected[best].y - y)) best = i
    }
    onSelect(points[best].id)
  }
  return (
    <div ref={ref} className="weight-chart" onPointerLeave={() => onSelect(undefined)}>
      <svg
        className="series-svg"
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="slider"
        aria-label={history[kind].label}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={index + 1}
        aria-valuetext={formatDate(selected.date) + ', ' + history[kind].value(selected.value)}
        onPointerDown={pointAt}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) pointAt(e)
        }}
      >
        {background}
        <g aria-hidden="true">
          <line className="chart-selection" x1={marker.x} x2={marker.x} y1={top} y2={bottom} />
          <circle className="chart-point weight-active-dot" data-active="true" cx={marker.x} cy={marker.y} r={6} />
        </g>
      </svg>
    </div>
  )
}
