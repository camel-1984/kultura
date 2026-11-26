import { useState } from 'react'
import { Button } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { WeightHistory } from '../components/WeightHistory'
import { Calendar } from '../components/Calendar'
import { EntryEditor } from '../components/DiaryForms'
import { formatDate, formatNumber, includesDate, isDate } from '../dates'
import { stageLabels, metrics, type Measurement, type Metric, type Workout } from '../domain'
import { useDiary } from '../store'

function formatValues(entry: Measurement) {
  return (Object.keys(metrics) as Metric[])
    .filter((metric) => entry.values[metric] !== undefined)
    .map((metric) => metrics[metric] + ' ' + formatNumber(entry.values[metric]!) + (metric === 'weight' ? ' кг' : ' см'))
    .join(' · ')
}
function GirthDisclosure({ entry }: { entry: Measurement }) {
  const [open, setOpen] = useState(false)
  const id = 'girth-' + entry.id
  return (
    <>
      <button className="girth-toggle" type="button" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((value) => !value)}>
        Обхваты · {Object.keys(entry.values).length}
        <span className="weight-chevron" aria-hidden="true" />
      </button>
      <div id={id} className="weight-disclosure" data-open={open} aria-hidden={!open} inert={!open}>
        <div className="weight-clip"><p>{formatValues(entry)}</p></div>
      </div>
    </>
  )
}
function summaryValue(value: string) {
  return value.split(/([/·])/).map((part, index) =>
    part === '/' || part === '·' ? <span className="summary-separator" key={index}>{part}</span> : part,
  )
}
type Editor = { kind: 'workout' | 'measurement'; entry?: Workout | Measurement; anchor: HTMLElement }
export function JournalPage() {
  const data = useDiary()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date') ?? ''
  const date = isDate(requested) ? requested : data.today
  const [editor, setEditor] = useState<Editor>()
  const [showWeight, setShowWeight] = useState(false)
  const [openedWeight, setOpenedWeight] = useState(false)
  const stage = data.stages.find((s) => includesDate(s, date))
  const program = data.periods.find((p) => includesDate(p, date))
  const workouts = [...data.workouts].reverse(),
    measures = [...data.measurements].reverse()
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
    ['Этап питания', stage ? stageLabels[stage.stage] + ' · ' + stage.weight + ' кг' : 'Нет этапа'],
    ['Программа', data.programs.find((p) => p.id === program?.programId)?.name ?? 'Нет программы'],
    [
      'Последняя тренировка',
      currentWorkout
        ? dayName(currentWorkout) + ' · ' + formatDate(currentWorkout.date, true)
        : 'Нет тренировок',
    ],
  ]
  return (
    <>
      <div className="page-top">
        <h1>Дневник</h1>
        <div className="actions journal-actions">
          <Button component={Link} variant="default" to={'/progress?to=' + date}>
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
              <dd>{summaryValue(v)}</dd>
            </div>
          ))}
          <div className="weight-card">
            <dt>
              <button
                type="button"
                className="weight-toggle"
                aria-expanded={showWeight}
                aria-controls="weight-history"
                onClick={() => {
                  setOpenedWeight(true)
                  setShowWeight((open) => !open)
                }}
              >
                Масса<span className="sr-only"> · график массы</span>
                <span className="weight-chevron" aria-hidden="true" />
              </button>
            </dt>
            <dd>
              {currentWeight
                ? summaryValue(formatNumber(currentWeight.values.weight!) + ' кг · ' + formatDate(currentWeight.date, true))
                : 'Нет замеров'}
            </dd>
          </div>
        </dl>
        <div
          id="weight-history"
          className="weight-disclosure"
          data-open={showWeight}
          aria-hidden={!showWeight}
          inert={!showWeight}
        >
          <div className="weight-clip">
            {openedWeight && <WeightHistory key={date} to={date} revision={data.revision} />}
          </div>
        </div>
      </section>
      <div className="columns calendar-layout journal-calendar">
        <Calendar
          today={data.today}
          date={date}
          marked={new Set(dates)}
          onSelect={(date) => setParams({ date })}
        />
        <section className="panel">
          <h2>Записи за {formatDate(date, true)}</h2>
          <div className="actions">
            <Button variant="default" onClick={(e) => setEditor({ kind: 'workout', anchor: e.currentTarget })}>Отметить тренировку</Button>
            <Button variant="default" onClick={(e) => setEditor({ kind: 'measurement', anchor: e.currentTarget })}>
              Добавить замер
            </Button>
          </div>
          {!dayWorkouts.length && !dayMeasures.length && (
            <p className="empty">В эту дату записей нет.</p>
          )}
          <ul className="rows">
            {dayWorkouts.map((w) => (
              <li key={w.id}>
                <div>
                  <strong>{dayName(w)}</strong>
                  {w.rating !== null && ' · ' + w.rating + '/10'}
                  {w.note && <p>{w.note}</p>}
                </div>
                <button className="text-action" onClick={(e) => setEditor({ kind: 'workout', entry: w, anchor: e.currentTarget })}>
                  Изменить
                </button>
              </li>
            ))}
            {dayMeasures.map((m) => (
              <li className="measure-row" key={m.id}>
                <div>
                  {m.values.weight !== undefined ? (
                    <strong>{formatValues(m)}</strong>
                  ) : (
                    <GirthDisclosure entry={m} />
                  )}
                  {m.note && <p>{m.note}</p>}
                </div>
                <button className="text-action" onClick={(e) => setEditor({ kind: 'measurement', entry: m, anchor: e.currentTarget })}>
                  Изменить
                </button>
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
