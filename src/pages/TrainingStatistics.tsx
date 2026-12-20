import { useReducedMotion } from '@mantine/hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { dayNumber } from '../../shared/calendar'
import { TrainingOrbit, timelineX } from '../components/TrainingOrbit'
import { formatDate, formatNumber } from '../dates'
import { useTrainingColor } from '../trainingColors'
import { ACCESSORY_ROUTINE_ID, type TrainingStatisticsGroup } from '../domain'
import { observeSize } from '../observeSize'
import { useDiary, useStore } from '../store'
import './trainingStatistics.css'

const groupPageSize = 8
const markDate = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const groupKey = ({ programId, dayId }: TrainingStatisticsGroup) => JSON.stringify([programId, dayId])

const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function activitySummary(groups: TrainingStatisticsGroup[] | null, today: string) {
  const currentMonth = today.slice(0, 7)
  const counts = new Map<string, number>()
  let total = 0
  for (const group of groups ?? []) {
    if (group.dayId === ACCESSORY_ROUTINE_ID) continue
    total += group.entries.length
    for (const { date } of group.entries) {
      const month = date.slice(0, 7)
      counts.set(month, (counts.get(month) ?? 0) + 1)
    }
  }

  let bestMonth = ''
  let bestCount = 0
  for (const [month, count] of counts) {
    if (count > bestCount || (count === bestCount && month > bestMonth)) {
      bestMonth = month
      bestCount = count
    }
  }
  return { total, currentMonth, currentCount: counts.get(currentMonth) ?? 0, bestCount, bestMonth }
}

function spreadLabels(points: number[], width: number) {
  const gap = Math.min(42, width / Math.max(1, points.length))
  let next = gap / 2
  const labels = points.map((point) => {
    const x = Math.max(point, next)
    next = x + gap
    return x
  })
  next = width - gap / 2
  for (let index = labels.length - 1; index >= 0; index--) {
    labels[index] = Math.min(labels[index], next)
    next = labels[index] - gap
  }
  return labels
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="training-stat-metric">
      <dt>{label}</dt>
      <dd><strong>{value}</strong><span>{detail}</span></dd>
    </div>
  )
}

function Pager({ page, total, label, onChange }: { page: number; total: number; label: string; onChange: (page: number) => void }) {
  if (total < 2) return null
  return (
    <div className="training-stats-pager" role="group" aria-label={label}>
      <button type="button" aria-label={'Назад: ' + label} aria-disabled={page === 0} onClick={() => { if (page > 0) onChange(page - 1) }}>←</button>
      <span aria-live="polite">{page + 1} / {total}</span>
      <button type="button" aria-label={'Дальше: ' + label} aria-disabled={page >= total - 1} onClick={() => { if (page < total - 1) onChange(page + 1) }}>→</button>
    </div>
  )
}

export default function TrainingStatistics() {
  const { revision, today } = useDiary()
  const { trainingStatistics } = useStore()
  const reduced = useReducedMotion(undefined, { getInitialValueInEffect: false })
  const sceneRef = useRef<HTMLDivElement>(null)
  const markers = useRef<HTMLUListElement>(null)
  const [sceneSize, setSceneSize] = useState({ width: 0, height: 0 })
  const sceneWidth = sceneSize.width
  const firstGroup = useRef<HTMLButtonElement>(null)
  const timelineBack = useRef<HTMLButtonElement>(null)
  const wasTimeline = useRef(false)
  const [groups, setGroups] = useState(() => trainingStatistics.get(revision) ?? null)
  const trainingColor = useTrainingColor(groups)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [selection, setSelection] = useState('')
  const [introDone, setIntroDone] = useState(false)
  const [groupPage, setGroupPage] = useState(0)
  const [timelineOffsets, setTimelineOffsets] = useState<Record<string, number>>({})

  useLayoutEffect(() => {
    const element = sceneRef.current!
    function measure() {
      const { clientWidth: width, clientHeight: height } = element
      if (width && height) setSceneSize((size) => size.width === width && size.height === height ? size : { width, height })
    }
    return observeSize(measure, element)
  }, [])

  useEffect(() => {
    let active = true
    setLoadError('')
    void trainingStatistics.load(revision).then((data) => {
      if (active) setGroups(data)
    }, (error: Error) => { if (active) setLoadError(error.message) })
    return () => { active = false }
  }, [trainingStatistics, revision, today, retry])

  const selected = groups?.findIndex((group) => groupKey(group) === selection) ?? -1
  const selectedGroup = groups?.[selected]
  const timeline = Boolean(selectedGroup)
  const intro = !introDone && !reduced
  const { total, currentMonth, currentCount, bestCount, bestMonth } = useMemo(() => activitySummary(groups, today), [groups, today])
  const dates = useMemo(() => [...new Set(selectedGroup?.entries.map(({ date }) => date))], [selectedGroup])
  const pages = Math.max(1, Math.ceil((groups?.length ?? 0) / groupPageSize))
  const activePage = Math.min(groupPage, pages - 1)
  const size = sceneWidth >= 960 ? 12 : sceneWidth >= 620 ? 9 : 6
  const timelinePages = Math.max(1, Math.ceil(dates.length / size))
  const activeTimelinePage = Math.min(Math.floor((timelineOffsets[selection] ?? 0) / size), timelinePages - 1)
  const end = dates.length - activeTimelinePage * size
  const visibleDates = dates.slice(Math.max(0, end - size), end)
  const firstDay = visibleDates.length ? dayNumber(visibleDates[0]) : 0
  const span = visibleDates.length > 1 ? dayNumber(visibleDates[visibleDates.length - 1]) - firstDay : 0
  const positions = visibleDates.map((date) => span ? (dayNumber(date) - firstDay) / span : 0.5)
  const points = positions.map((position) => timelineX(sceneWidth, position))
  const labels = spreadLabels(points, sceneWidth)
  const spread = labels.some((label, index) => Math.abs(label - points[index]) > 0.5)

  useLayoutEffect(() => {
    if (timeline === wasTimeline.current) return
    if (timeline) timelineBack.current?.focus()
    else firstGroup.current?.focus()
    wasTimeline.current = timeline
  }, [timeline])

  function choose(group: TrainingStatisticsGroup) {
    const key = groupKey(group)
    setSelection((current) => current === key ? '' : key)
  }

  return (
    <section className="training-stats" aria-labelledby="training-stats-title"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !timeline) return
        event.preventDefault()
        setSelection('')
      }}>
      <header className="training-stats-header">
        {timeline
          ? <button type="button" className="back" ref={timelineBack} onClick={() => setSelection('')}>← Назад</button>
          : <Link className="back" to="/programs">← Тренировки</Link>}
        <h1 id="training-stats-title">Статистика</h1>
      </header>
      <div className="training-stats-stage" ref={sceneRef}
        style={selectedGroup ? { '--training-active': trainingColor(selectedGroup) } as CSSProperties : undefined}>
        {loadError ? (
          <div className="training-stats-message" role="alert">
            <p>{loadError}</p>
            <button type="button" className="training-stats-button" onClick={() => setRetry(retry + 1)}>Повторить</button>
          </div>
        ) : !groups || !sceneWidth ? (
          <p role="status" className="training-stats-message">Собираем историю…</p>
        ) : !groups.length ? (
          <div className="training-stats-message">
            <p>Сохранённых тренировок пока нет.</p>
            <Link className="training-stats-button" to="/">Открыть Дневник</Link>
          </div>
        ) : (
          <div className="training-stats-art" data-intro={intro || undefined}
            onAnimationEnd={(event) => { if (event.animationName === 'training-orbit-enter') setIntroDone(true) }}>
            <div className="training-orbit-layer">
              <TrainingOrbit groups={groups} colorForDay={trainingColor} size={sceneSize} markers={markers} selected={selected} reduced={reduced}
                onSelect={(index) => choose(groups[index])} />
              {selectedGroup && visibleDates.length > 0 && (
                <ul ref={markers} className="training-timeline-marks" role="list" aria-label="Тренировки по датам" data-spread={spread || undefined}>
                  {visibleDates.map((date, index) => {
                    const offset = labels[index] - points[index]
                    return (
                      <li key={date} data-position={positions[index]}
                        style={{ left: points[index], top: '55%', '--training-label-offset': offset + 'px' } as CSSProperties}>
                        <span className="training-timeline-dot" aria-hidden="true" />
                        {Math.abs(offset) > 0.5 && (
                          <svg className="training-timeline-leader" width="1" height="1" aria-hidden="true">
                            <line x1="0" y1="6" x2={offset} y2="15" />
                          </svg>
                        )}
                        <time className="training-timeline-date" dateTime={date} aria-label={formatDate(date)}>
                          {markDate.format(new Date(date))}
                        </time>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            {!timeline && (
              <>
                <div className="training-orbit-total">
                  <strong data-testid="training-total">{formatNumber(total)}</strong>
                  <span>Тренировок за всё время</span>
                </div>
                <dl className="training-stats-metrics training-overview-metrics">
                  <Metric label="Текущий месяц" value={formatNumber(currentCount)}
                    detail={monthLabel.format(new Date(currentMonth + '-01'))} />
                  <Metric label="Самый активный месяц" value={formatNumber(bestCount)}
                    detail={bestMonth ? monthLabel.format(new Date(bestMonth + '-01')) : ''} />
                </dl>
              </>
            )}
            {selectedGroup && visibleDates.length > 0 && (
              <>
                <div className="training-timeline-title">
                  <h2>{selectedGroup.day}</h2>
                  <span>{selectedGroup.program} · {formatNumber(selectedGroup.entries.length)} трен.</span>
                </div>
                {timelinePages > 1 && (
                  <div className="training-timeline-controls">
                    <Pager page={activeTimelinePage} total={timelinePages} label="Диапазоны тренировок"
                      onChange={(page) => { setTimelineOffsets((offsets) => ({ ...offsets, [selection]: size * page })) }} />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {groups && groups.length > 0 && (
        <div className="training-stats-controls training-overview-controls" data-intro={intro || undefined}>
          <div className="training-stats-groups" role="group" aria-label="Тренировочные дни">
            {groups.slice(activePage * groupPageSize, (activePage + 1) * groupPageSize).map((group, index) => (
              <button type="button" key={groupKey(group)} ref={index === 0 ? firstGroup : undefined}
                title={group.day + ' · ' + group.program} aria-pressed={groupKey(group) === selection}
                onClick={() => choose(group)}
                style={{ '--training-active': trainingColor(group) } as CSSProperties}>
                <span className="training-group-dot" aria-hidden="true" />
                <span className="training-group-label"><strong>{group.day}</strong><small>{group.program}</small></span>
                <strong className="training-group-count">{formatNumber(group.entries.length)}</strong>
              </button>
            ))}
          </div>
          <Pager page={activePage} total={pages} label="Группы тренировок" onChange={setGroupPage} />
        </div>
      )}
    </section>
  )
}
