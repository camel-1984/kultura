import { EditButton } from '../components/EditButton'
import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { DiaryHistory } from '../components/DiaryHistory'
import { Calendar } from '../components/Calendar'
import { EntryDisclosure } from '../components/EntryDisclosure'
import { EntryEditor } from '../components/DiaryForms'
import { formatDate, formatNumber, includesDate, isDate } from '../dates'
import { stageLabels, metrics, type Measurement, type Metric, type Workout } from '../domain'
import { useDiary, useStore } from '../store'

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
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    observer.observe(full)
    return () => observer.disconnect()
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
type Editor = { kind: 'workout' | 'measurement'; entry?: Workout | Measurement; anchor: HTMLElement }
export function JournalPage() {
  const data = useDiary()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date') ?? ''
  const registered = data.profile?.diaryStartedOn ?? data.today
  const selectedDate = isDate(requested) && requested >= registered ? requested : data.today
  const { ready } = useStore()
  const [loadedDate, setLoadedDate] = useState(selectedDate)
  if (ready && loadedDate !== selectedDate) setLoadedDate(selectedDate)
  const date = ready ? selectedDate : loadedDate
  const [editor, setEditor] = useState<Editor>()
  const [histories, setHistories] = useState<Partial<Record<'weight' | 'rating', boolean>>>({})
  const stage = data.stages.find((s) => includesDate(s, date))
  const program = data.periods.find((p) => includesDate(p, date))
  const workouts = data.workouts.filter(({ date }) => date >= registered).reverse(),
    measures = data.measurements.filter(({ date }) => date >= registered).reverse()
  const dayName = (e: Workout) => data.days.find((d) => d.id === e.dayId)?.name ?? ''
  const currentWorkout = workouts.find((w) => w.date <= date)
  const currentWeight = measures.find((m) => m.date <= date && m.values.weight !== undefined)
  const dayWorkouts = workouts.filter((w) => w.date === date),
    dayMeasures = measures.filter((m) => m.date === date)
  const month = date.slice(0, 7)
  const dates = [
    ...new Set(
      [...workouts, ...measures].map((e) => e.date).filter((d) => d.startsWith(month)),
    ),
  ]
    .sort()
    .reverse()
  const summary = [
    ['Этап питания', stage ? <SummaryLine label={stageLabels[stage.stage]}
      short={stage.stage === 'maintenance' ? 'Maint.' : stageLabels[stage.stage]}
      detail={formatNumber(stage.weight) + '\u00a0кг'} /> : 'Нет этапа'],
    ['Программа', summaryValue((data.programs.find((p) => p.id === program?.programId)?.name ?? 'Нет программы')
      .replace(/\s*\/\s*/g, ' / '))],
  ] as const
  return (
    <>
      <div className="page-top">
        <h1>Дневник</h1>
        <div className="actions journal-actions">
          <Button component={Link} variant="default" to="/progress">
            Прогресс
          </Button>
          <Button component={Link} variant="default" to={'/recovery?date=' + date}>
            Восстановление
          </Button>
        </div>
      </div>
      <section className="journal-overview">
        <h2>Сводка на {formatDate(date)}</h2>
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
                ? <SummaryLine label={dayName(currentWorkout)} short={workoutInitials(dayName(currentWorkout))}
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
                  onClick={() => setHistories((current) => ({ ...current, [kind]: !current[kind] }))}
                >
                  {label}<span className="sr-only"> · {chartLabel}</span>
                  <span className="weight-chevron" aria-hidden="true" />
                </button>
              </dt>
              <dd>{typeof value === 'string' ? summaryValue(value) : value}</dd>
            </div>
          ))}
        </dl>
        {(['weight', 'rating'] as const).map((kind) => (
          <div
            key={kind}
            id={kind + '-history'}
            className="weight-disclosure chart-disclosure"
            data-open={histories[kind] === true}
            aria-hidden={histories[kind] !== true}
            inert={histories[kind] !== true}
          >
            <div className="weight-clip">
              <DiaryHistory kind={kind} to={date} through={date > data.today ? date : data.today}
                revision={data.revision} started={histories[kind] !== undefined} />
            </div>
          </div>
        ))}
      </section>
      <div className="columns calendar-layout journal-calendar">
        <Calendar
          today={data.today}
          min={registered}
          date={selectedDate}
          marked={new Set(dates)}
          onSelect={(date) => setParams({ date })}
        />
        <section className="panel" inert={!ready} aria-busy={!ready}>
          <h2>Записи за {formatDate(date, true)}</h2>
          <div className="actions">
            <Button variant="default" disabled={dayWorkouts.length > 0}
              onClick={(e) => setEditor({ kind: 'workout', anchor: e.currentTarget })}>Отметить тренировку</Button>
            <Button variant="default"
              disabled={dayMeasures.some((m) => m.values.weight !== undefined) && dayMeasures.some((m) => m.values.weight === undefined)}
              onClick={(e) => setEditor({ kind: 'measurement', anchor: e.currentTarget })}>
              Добавить замер
            </Button>
          </div>
          {!dayWorkouts.length && !dayMeasures.length && (
            <p className="empty">В эту дату записей нет.</p>
          )}
          <ul className="rows">
            {dayWorkouts.map((w) => {
              const rating = w.rating === null ? '' : ' · ' + w.rating + '/4'
              return (
                <li className="entry-row" key={w.id}>
                  <div>
                    {w.note
                      ? <EntryDisclosure label={dayName(w) + rating}><p className="entry-note">{w.note}</p></EntryDisclosure>
                      : <><strong>{dayName(w)}</strong>{rating}</>}
                  </div>
                  <EditButton onClick={(e) => setEditor({ kind: 'workout', entry: w, anchor: e.currentTarget })} />
                </li>
              )
            })}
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
                <EditButton onClick={(e) => setEditor({ kind: 'measurement', entry: m, anchor: e.currentTarget })} />
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="month-history" aria-labelledby="month-history-title">
        <h2 id="month-history-title" className="history-title">История месяца</h2>
        {!dates.length ? (
          <p className="empty">В этом месяце записей нет.</p>
        ) : (
          <ul className="rows">
            {dates.map((d) => (
              <li key={d}>
                <time dateTime={d}>{formatDate(d, true)}</time>
                <strong className="month-value">
                  {[
                    ...workouts.filter((w) => w.date === d).map(dayName),
                    ...measures
                      .filter((m) => m.date === d)
                      .map((m) =>
                        m.values.weight === undefined ? 'Обхваты' : formatNumber(m.values.weight) + ' кг',
                      ),
                  ].join(' · ')}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      {editor && (
        <EntryEditor
          {...editor}
          date={date}
          close={() => setEditor(undefined)}
          done={(date) => {
            setEditor(undefined)
            setParams({ date })
          }}
        />
      )}
    </>
  )
}
