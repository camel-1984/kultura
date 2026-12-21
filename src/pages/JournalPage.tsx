import { EditButton } from '../components/EditButton'
import { type Ref, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { progressScreen } from '../trainingScreens'
import { Button } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { DiaryHistory } from '../components/DiaryHistory'
import { Calendar } from '../components/Calendar'
import { EntryDisclosure } from '../components/EntryDisclosure'
import { EntryEditor } from '../components/DiaryForms'
import { DiaryExport } from '../components/DiaryExport'
import { formatDate, formatNumber, includesDate, isDate } from '../dates'
import { ACCESSORY_ROUTINE_ID, stageLabels, metrics, type Measurement, type Metric, type Workout } from '../domain'
import { observeSize } from '../observeSize'
import { isDesktop, useDiary, useStore } from '../store'

function formatValues(entry: Measurement) {
  return (Object.keys(metrics) as Metric[])
    .filter((metric) => entry.values[metric] !== undefined)
    .map((metric) => metrics[metric] + ' ' + formatNumber(entry.values[metric]!) + (metric === 'weight' ? '\u00a0кг' : '\u00a0см'))
    .join(' · ')
}
function summaryValue(value: string) {
  return value.split(/([/·])/).map((part, index) =>
    part === '/' || part === '·' ? <span className="summary-separator" key={index}>{part}</span> : part,
  )
}
function SummaryLine({ label, short, detail }: { label: string; short: string; detail: string }) {
  const line = useRef<HTMLSpanElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const box = line.current!
    const full = probe.current!
    const measure = () => setCompact(full.getBoundingClientRect().width > box.getBoundingClientRect().width)
    return observeSize(measure, box, full)
  }, [label, detail])
  return (
    <span className="summary-line" ref={line} title={label + ' · ' + detail}>
      <span className="summary-probe" ref={probe} aria-hidden="true">{label} · {detail}</span>
      <span className="summary-line-label">{compact ? short : label}</span>
      <span className="summary-separator">·</span>
      <span>{detail}</span>
    </span>
  )
}
function workoutInitials(name: string) {
  return (name.match(/[\p{L}\p{N}]+|[&/]/gu) ?? [])
    .map((part) => [...part][0].toLocaleUpperCase()).join(' ')
}
type Editor = { kind: 'workout' | 'measurement'; entry?: Workout | Measurement; date: string; anchor: HTMLElement }
export function JournalPage({ collapseCharts }: { collapseCharts: Ref<() => void> }) {
  const data = useDiary()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date') ?? ''
  const registered = data.profile?.diaryStartedOn ?? data.today
  const hasDate = isDate(requested) && requested >= registered && requested <= data.today
  const selectedDate = hasDate ? requested : data.today
  const { ready, preparePage } = useStore()
  const [loadedDate, setLoadedDate] = useState(selectedDate)
  if (ready && loadedDate !== selectedDate) setLoadedDate(selectedDate)
  const date = ready ? selectedDate : loadedDate
  const recoverySearch = isDesktop && !hasDate ? '' : '?date=' + date
  const prepareRecovery = () => preparePage('/recovery', recoverySearch)
  const [editor, setEditor] = useState<Editor>()
  const workouts = useMemo(() => data.workouts.filter(w => w.date >= registered).reverse(), [data.workouts, registered])
  const measures = useMemo(() => data.measurements.filter(m => m.date >= registered).reverse(), [data.measurements, registered])
  const names = useMemo(() => new Map(data.days.map(day => [day.id, day.name])), [data.days])
  const entries = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const content = entries.current!
    const layout = content.closest<HTMLElement>('.journal-calendar')!
    const measure = () => {
      if (content.querySelector('.entry-toggle[aria-expanded="true"]')) return
      for (const details of content.querySelectorAll('.weight-disclosure')) {
        if (details.getBoundingClientRect().height) return
      }
      layout.style.setProperty('--closed-entries-height', content.getBoundingClientRect().height + 'px')
    }
    return observeSize(measure, content)
  }, [])
  const currentWorkout = workouts.find((w) => w.date <= date && w.dayId !== ACCESSORY_ROUTINE_ID)
  const currentWeight = measures.find((m) => m.date <= date && m.values.weight !== undefined)
  const dayWorkouts = workouts.filter((w) => w.date === date)
    .sort((a, b) => Number(a.dayId === ACCESSORY_ROUTINE_ID) - Number(b.dayId === ACCESSORY_ROUTINE_ID)),
    dayMeasures = measures.filter((m) => m.date === date)
      .sort((a, b) => Number(a.values.weight === undefined) - Number(b.values.weight === undefined))
  const hasAccessoryOption = names.has(ACCESSORY_ROUTINE_ID)
  const workoutSlotsFilled = dayWorkouts.some((w) => w.dayId !== ACCESSORY_ROUTINE_ID) &&
    (!hasAccessoryOption || dayWorkouts.some((w) => w.dayId === ACCESSORY_ROUTINE_ID))
  const month = date.slice(0, 7)
  const { byDate, dates, marked } = useMemo(() => {
    const byDate = new Map<string, { label: string; short: string }[]>()
    function add(date: string, label: string, short = label) {
      const entries = byDate.get(date)
      if (entries) entries.push({ label, short })
      else byDate.set(date, [{ label, short }])
    }
    for (const workout of workouts) {
      if (!workout.date.startsWith(month)) continue
      const label = names.get(workout.dayId) ?? ''
      add(workout.date, label, label.length > 14 ? workoutInitials(label) || label : label)
    }
    for (const { date, values } of measures) {
      if (date.startsWith(month)) add(date, values.weight === undefined ? 'Обхваты' : formatNumber(values.weight) + '\u00a0кг')
    }
    const dates = [...byDate.keys()].sort().reverse()
    return { byDate, dates, marked: new Set(dates) }
  }, [month, workouts, measures, names])
  return (
    <>
      <div className="page-top">
        <h1>Дневник</h1>
        <div className="actions journal-actions">
          <Button component={Link} variant="default" to="/progress"
            onPointerEnter={isDesktop ? progressScreen.preload : undefined}
            onFocus={isDesktop ? progressScreen.preload : undefined}>
            Прогресс
          </Button>
          <Button component={Link} variant="default" to={'/recovery' + recoverySearch}
            onPointerEnter={prepareRecovery} onFocus={prepareRecovery}>
            Восстановление
          </Button>
        </div>
      </div>
      <JournalOverview collapseCharts={collapseCharts} date={date} workout={currentWorkout} weight={currentWeight} />
      <div className="columns calendar-layout journal-calendar">
        <Calendar
          today={data.today}
          min={registered}
          date={selectedDate}
          marked={marked}
          onSelect={(date) => setParams(isDesktop && date === data.today ? {} : { date })}
        />
        <section className="panel" inert={!ready} aria-busy={!ready}>
          <div className="journal-entries" ref={entries}>
            <h2>Записи за {formatDate(date, true)}</h2>
            <div className="actions">
              <Button variant="default" disabled={workoutSlotsFilled}
                onClick={(e) => setEditor({ kind: 'workout', date, anchor: e.currentTarget })}>Отметить тренировку</Button>
              <Button variant="default"
                disabled={dayMeasures.some((m) => m.values.weight !== undefined) && dayMeasures.some((m) => m.values.weight === undefined)}
                onClick={(e) => setEditor({ kind: 'measurement', date, anchor: e.currentTarget })}>
                Добавить замер
              </Button>
            </div>
            {!dayWorkouts.length && !dayMeasures.length && (
              <p className="empty">В эту дату записей нет.</p>
            )}
            <ul className="rows">
              {dayMeasures.map((m) => (
                <li className="entry-row" key={m.id}>
                  <div>
                    {m.values.weight !== undefined ? (
                      m.note
                        ? <EntryDisclosure label={formatValues(m)}><p className="entry-note">{m.note}</p></EntryDisclosure>
                        : <strong>{formatValues(m)}</strong>
                    ) : (
                      <EntryDisclosure label={'Обхваты · ' + Object.keys(m.values).length}>
                        <p>{formatValues(m)}</p>
                        {m.note && <p className="entry-note">{m.note}</p>}
                      </EntryDisclosure>
                    )}
                  </div>
                  <EditButton onClick={(e) => setEditor({ kind: 'measurement', entry: m, date, anchor: e.currentTarget })} />
                </li>
              ))}
              {dayWorkouts.map((w) => {
                const rating = w.rating === null ? '' : ' · ' + w.rating + '/4'
                return (
                  <li className="entry-row" key={w.id}>
                    <div>
                      {w.note
                        ? <EntryDisclosure label={(names.get(w.dayId) ?? '') + rating}><p className="entry-note">{w.note}</p></EntryDisclosure>
                        : <><strong>{names.get(w.dayId)}</strong>{rating}</>}
                    </div>
                    <EditButton onClick={(e) => setEditor({ kind: 'workout', entry: w, date, anchor: e.currentTarget })} />
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      </div>
      <section className="month-history" aria-labelledby="month-history-title">
        <h2 id="month-history-title" className="history-title">История месяца</h2>
        {!dates.length ? (
          <p className="empty">В этом месяце записей нет.</p>
        ) : (
          <ul className="rows">
            {dates.map((d) => {
              const entries = byDate.get(d)!
              const full = entries.map(({ label }) => label).join(' · ')
              const compact = entries.length > 1 && full.length > 32
              return (
                <li key={d}>
                  <time dateTime={d}>{formatDate(d, true)}</time>
                  <strong className="month-value" title={full}>
                    {compact ? entries.map(({ short }) => short).join(' · ') : full}
                  </strong>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {editor && (
        <EntryEditor
          {...editor}
          close={() => setEditor(undefined)}
          done={(date) => {
            setEditor(undefined)
            setParams(isDesktop && date === data.today ? {} : { date })
          }}
        />
      )}
    </>
  )
}

function JournalOverview({ date, workout: currentWorkout, weight: currentWeight, collapseCharts }: {
  collapseCharts: Ref<() => void>
  date: string
  workout?: Workout
  weight?: Measurement
}) {
  const data = useDiary()
  const name = data.days.find((d) => d.id === currentWorkout?.dayId)?.name ?? ''
  const [exportAnchor, setExportAnchor] = useState<HTMLElement>()
  type ChartKind = 'weight' | 'rating'
  const [histories, setHistories] = useState<Partial<Record<ChartKind, boolean>>>({})
  const [firstChart, setFirstChart] = useState<ChartKind>('weight')
  const chartOrder: ChartKind[] = firstChart === 'weight' ? ['weight', 'rating'] : ['rating', 'weight']
  function toggleChart(kind: ChartKind) {
    if (!histories[kind]) setFirstChart(kind)
    setHistories(current => ({ ...current, [kind]: !current[kind] }))
  }
  useImperativeHandle(collapseCharts, () => () => {
    setHistories(({ weight, rating }) => ({
      weight: weight === undefined ? undefined : false,
      rating: rating === undefined ? undefined : false,
    }))
  }, [])
  const stage = data.stages.find((s) => includesDate(s, date))
  const program = data.periods.find((p) => includesDate(p, date))
  const summary = [
    ['Этап питания', stage ? <SummaryLine label={stageLabels[stage.stage]}
      short={stage.stage === 'maintenance' ? 'Maint.' : stageLabels[stage.stage]}
      detail={formatNumber(stage.weight) + '\u00a0кг'} /> : 'Нет этапа'],
    ['Программа', summaryValue((data.programs.find((p) => p.id === program?.programId)?.name ?? 'Нет программы')
      .replace(/\s*\/\s*/g, ' / '))],
  ] as const
  return (
    <section className="journal-overview">
      <h2>{isDesktop ? <button type="button" className="summary-export" aria-description="Выгрузить всё"
        onClick={(event) => setExportAnchor(event.currentTarget)}>Сводка</button> : 'Сводка'} на {formatDate(date)}</h2>
      {exportAnchor && <DiaryExport anchor={exportAnchor} close={() => setExportAnchor(undefined)} />}
      <dl className="summary summary-large-values journal-summary">
        {summary.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {([
          {
            kind: 'rating',
            label: 'Последняя тренировка',
            chartLabel: 'график оценок',
            value: currentWorkout
              ? <SummaryLine label={name} short={workoutInitials(name)}
                detail={formatDate(currentWorkout.date, true)} />
              : 'Нет тренировок',
          },
          {
            kind: 'weight',
            label: 'Масса',
            chartLabel: 'график массы',
            value: currentWeight
              ? formatNumber(currentWeight.values.weight!) + '\u00a0кг · ' + formatDate(currentWeight.date, true)
              : 'Нет замеров',
          },
        ] as const).map(({ kind, label, chartLabel, value }) => (
          <div key={kind} className={kind + '-card chart-card'}>
            <dt>
              <button
                type="button"
                className="weight-toggle"
                aria-expanded={histories[kind] === true}
                aria-controls={kind + '-history'}
                onClick={() => toggleChart(kind)}
              >
                {label}<span className="sr-only"> · {chartLabel}</span>
                <span className="weight-chevron" aria-hidden="true" />
              </button>
            </dt>
            <dd>{typeof value === 'string' ? summaryValue(value) : value}</dd>
          </div>
        ))}
      </dl>
      {chartOrder.map((kind) => (
        <div
          key={kind}
          id={kind + '-history'}
          className="weight-disclosure chart-disclosure"
          data-open={histories[kind] === true}
          aria-hidden={histories[kind] !== true}
          inert={histories[kind] !== true}
        >
          <div className="weight-clip">
            {histories[kind] !== undefined && (
              <DiaryHistory kind={kind} to={date} through={data.today} revision={data.revision} />
            )}
          </div>
        </div>
      ))}
    </section>
  )
}
