import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@mantine/core'
import { formatDate, isDate, parseDate } from '../dates'
import { ACCESSORY_ROUTINE_ID } from '../domain'
import { useDiary } from '../store'
import { DayField } from './Forms'
import { LoadingRegion, SkeletonBlock } from './Skeleton'
import { ChronologyDetail } from './ChronologyDetail'
import { ChronologyPlot, type TimelineSlot } from './ChronologyPlot'
import { dayNumber, dayString, periodLabel, scaleIndex, scaleLabel, scaleStart, useChronology,
  type ChronologyDay, type ChronologyScale } from './chronologyData'
import { useChronologyMotion } from './useChronologyMotion'
import './chronology.css'

const fullDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full' })
const scales = { day: 'Дни', week: 'Недели', month: 'Месяцы' } satisfies Record<ChronologyScale, string>
const scaleList = Object.keys(scales) as ChronologyScale[]
const mainWorkout = (day: ChronologyDay) => Number(day.workouts.some(({ dayId }) => dayId !== ACCESSORY_ROUTINE_ID))
const hasEntry = (day: ChronologyDay) => day.workouts.length > 0 || day.measurements.length > 0 ||
  day.complete || Boolean(day.recovery) || day.overrides.length > 0

export function Chronology() {
  const diary = useDiary()
  const start = dayNumber(diary.profile?.diaryStartedOn ?? diary.today)
  const end = dayNumber(diary.today)
  const [scale, setScale] = useState<ChronologyScale>('day')
  const [dateField, setDateField] = useState(false)
  const summary = useRef<HTMLDivElement>(null)
  const summaryContent = useRef<HTMLDivElement>(null)
  const { rail, width, date, index, visibleIndex, firstIndex, lastIndex, step, targetDay, go, move, advance } =
    useChronologyMotion(scale, start, end)
  const dateValue = dayString(date)
  const heading = useId(), railId = useId(), summaryId = useId()
  const anchor = Math.round(width * 2 / 3)
  const windowSize = 8
  const windowIndex = firstIndex + Math.floor((visibleIndex - firstIndex) / windowSize) * windowSize
  const fromIndex = Math.max(firstIndex, windowIndex - Math.ceil(anchor / step) - windowSize)
  const toIndex = Math.min(lastIndex, windowIndex + Math.ceil((width - anchor) / step) + windowSize * 2)
  const slice = useChronology(
    Math.max(start, scaleStart(scale, fromIndex)),
    Math.min(end, scaleStart(scale, toIndex + 1) - 1),
    diary.revision,
    targetDay ?? date,
  )

  useLayoutEffect(() => {
    const outer = summary.current!
    const content = summaryContent.current!
    let measured = -1
    function setHeight(height: number) {
      if (height === measured) return
      measured = height
      outer.style.setProperty('--chronology-summary-size', height + 'px')
    }
    setHeight(content.getBoundingClientRect().height)
    const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize[0].blockSize))
    observer.observe(content, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])

  const changeDates = useMemo(() => new Set(
    [...diary.periods, ...diary.stages].map(({ start }) => start),
  ), [diary.periods, diary.stages])
  const slots = useMemo(() => {
    const slots: TimelineSlot[] = []
    for (let slot = fromIndex; slot <= toIndex; slot++) {
      const beginning = scaleStart(scale, slot)
      const [label, caption] = scaleLabel(scale, dayString(beginning))
      const item: TimelineSlot = { index: slot, label, caption, workouts: 0, nutrition: 0, other: false }
      const final = Math.min(end, scaleStart(scale, slot + 1) - 1)
      for (let day = Math.max(start, beginning); day <= final; day++) {
        const daily = slice.get(day)
        const loaded = daily && !(daily instanceof Error) ? daily : undefined
        if (!loaded) continue
        for (const measurement of loaded.measurements) {
          if (measurement.values.weight !== undefined) item.mass = { value: measurement.values.weight }
        }
        item.workouts += mainWorkout(loaded)
        item.nutrition += Number(loaded.complete)
        item.other ||= Boolean(loaded.recovery || loaded.overrides.length || loaded.measurements.some(({ values }) =>
          Object.keys(values).some((metric) => metric !== 'weight')))
      }
      slots.push(item)
    }
    return slots
  }, [fromIndex, toIndex, scale, start, end, slice])

  const recordedDates = useMemo(() => {
    const dates: string[] = []
    if (scale === 'day') return dates
    const first = Math.max(start, scaleStart(scale, index))
    const last = Math.min(end, scaleStart(scale, index + 1) - 1)
    for (let day = first; day <= last; day++) {
      const key = dayString(day)
      const entry = slice.get(day)
      if (changeDates.has(key) || (entry && !(entry instanceof Error) && hasEntry(entry))) dates.push(key)
    }
    return dates
  }, [start, end, scale, index, slice, changeDates])

  const title = fullDate.format(parseDate(dateValue))
  const { selected, week } = useMemo(() => {
    const selected = slice.get(date)
    const week = { workouts: 0, nutrition: 0 }
    for (let day = Math.max(date - 6, start); day <= date; day++) {
      const entry = slice.get(day)
      if (!entry || entry instanceof Error) return { selected, week: undefined }
      week.workouts += mainWorkout(entry)
      week.nutrition += Number(entry.complete)
    }
    return { selected, week }
  }, [date, slice, start])
  const controlIndex = targetDay === null ? visibleIndex : scaleIndex(scale, targetDay)
  const before = scale === 'day' ? 'Предыдущий день' : scale === 'week' ? 'Предыдущая неделя' : 'Предыдущий месяц'
  const after = scale === 'day' ? 'Следующий день' : scale === 'week' ? 'Следующая неделя' : 'Следующий месяц'

  return (
    <section className="chronology panel" aria-labelledby={heading}>
      <div className="chronology-header">
        <h2 id={heading}>Хронология</h2>
        <div className="chronology-scales" role="group" aria-label="Масштаб хронологии">
          {scaleList.map((mode) => <button key={mode} type="button" aria-pressed={mode === scale}
            aria-controls={railId} onClick={() => setScale(mode)}>{scales[mode]}</button>)}
        </div>
      </div>
      <div className="chronology-instrument" style={{ '--chronology-anchor': anchor + 'px' } as CSSProperties}>
        <div className="chronology-needle" aria-hidden="true" />
        <div
          className="chronology-rail"
          id={railId}
          ref={rail}
          aria-label="Шкала дат"
          aria-controls={summaryId}
          role="slider"
          aria-valuemin={start}
          aria-valuemax={end}
          aria-valuenow={date}
          aria-valuetext={title}
          onClick={(event) => {
            const tick = (event.target as Element).closest<HTMLElement>('[data-slot]')
            if (tick) move(Number(tick.dataset.slot))
          }}
        >
          <div className="chronology-track" style={{ '--travel': (lastIndex - firstIndex) * step + 'px' } as CSSProperties}>
            <ChronologyPlot {...{ slots, scale, step }} programs={diary.periods} stages={diary.stages} lastDay={end}
              offset={anchor + (fromIndex - firstIndex - 0.5) * step} selected={index} moving={targetDay !== null} />
            {slots.map((slot) => <span key={slot.index} className="chronology-tick"
              data-slot={slot.index} data-date={dayString(scaleStart(scale, slot.index))} data-selected={slot.index === index}
              style={{ left: anchor + (slot.index - firstIndex) * step, width: step }} aria-hidden="true">
              <span className="chronology-tick-face"><strong>{slot.label}</strong><small>{slot.caption}</small></span>
            </span>)}
          </div>
        </div>
      </div>
      <div className="chronology-legend" aria-hidden="true">
        <span className="chronology-key-workout">Тренировки</span>
        <span className="chronology-key-nutrition">Питание</span>
        <span className="chronology-key-other">Другие записи</span>
        {diary.periods.length > 0 && <span className="chronology-key-program">Смена программы</span>}
        {diary.stages.length > 0 && <span className="chronology-key-stage">Смена этапа</span>}
      </div>
      <div className="chronology-selection">
        <div>
          <time dateTime={dateValue} aria-live="polite">{title}</time>
          {scale !== 'day' && <p className="chronology-period">{periodLabel(
            Math.max(start, scaleStart(scale, index)), Math.min(end, scaleStart(scale, index + 1) - 1), scale)}</p>}
        </div>
        <div className="chronology-nav">
          <div className="chronology-date-control">
            {dateField ? <form className="chronology-jump"
              onSubmit={(event) => {
                event.preventDefault()
                const next = String(new FormData(event.currentTarget).get('date') ?? '')
                if (!isDate(next)) return
                go(dayNumber(next))
                setDateField(false)
              }}>
              <DayField label="Перейти к дате" value={dateValue} min={dayString(start)} max={diary.today} required />
              <Button type="submit" variant="default" size="compact-sm" aria-label="Открыть дату">→</Button>
              <Button type="button" variant="default" size="compact-sm" aria-label="Закрыть выбор даты"
                onClick={() => setDateField(false)}>×</Button>
            </form> : <Button variant="default" size="compact-sm"
              onClick={() => setDateField(true)}>К дате</Button>}
          </div>
          <Button variant="default" size="compact-sm" disabled={(targetDay ?? date) === end} onClick={() => go(end)}>{formatDate(diary.today, true)}</Button>
          <div className="chronology-arrows">
            <Button variant="default" size="compact-sm" aria-label={before} disabled={controlIndex === firstIndex}
              onClick={() => advance(-1)}>←</Button>
            <Button variant="default" size="compact-sm" aria-label={after} disabled={controlIndex === lastIndex}
              onClick={() => advance(1)}>→</Button>
          </div>
        </div>
      </div>
      {recordedDates.length > 0 && <div className="chronology-dates" role="group" aria-label="Даты с записями">
        {recordedDates.map((day) => <button key={day} type="button" aria-pressed={day === dateValue}
          onClick={() => go(dayNumber(day))}>{formatDate(day, true)}</button>)}
      </div>}
      <div id={summaryId} ref={summary} className="chronology-summary" aria-busy={!selected}>
        <div ref={summaryContent} className="chronology-summary-content">
          {selected instanceof Error && <div className="chronology-retry">
            <p className="error-line" role="alert">{selected.message}</p>
            <Button variant="default" size="compact-sm" onClick={slice.retry}>Повторить</Button>
          </div>}
          {selected && !(selected instanceof Error)
            ? <ChronologyDetail key={dateValue} day={selected} date={dateValue} diary={diary}
                week={week} />
            : !selected && (
              <LoadingRegion label="Загрузка записей" className="chronology-loading">
                {Array.from({ length: 8 }, (_, index) => (
                  <div key={index} className="chronology-detail skeleton-stack">
                    <SkeletonBlock height={13} width="62%" />
                    <SkeletonBlock height={12} width="84%" />
                  </div>
                ))}
              </LoadingRegion>
            )}
        </div>
      </div>
    </section>
  )
}
