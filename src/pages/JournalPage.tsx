import { useState } from 'react'
import { Button } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { WeightHistory } from '../components/WeightHistory'
import { Calendar } from '../components/Calendar'
import { EntryEditor } from '../components/DiaryForms'
import { formatDate, formatNumber, includesDate, isDate, latestFirst } from '../dates'
import { stageLabels, metrics, type Measurement, type Metric, type Workout } from '../domain'
import { useDiary } from '../store'

export function formatValues(entry: Measurement) {
  return (Object.entries(entry.values) as [Metric, number][])
    .map(([k, v]) => metrics[k] + ' ' + formatNumber(v) + (k === 'weight' ? ' кг' : ' см'))
    .join(' · ')
}
type Editor = { kind: 'workout' | 'measurement'; entry?: Workout | Measurement }
export function JournalPage() {
  const data = useDiary()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date') ?? ''
  const date = isDate(requested) ? requested : data.today
  const [editor, setEditor] = useState<Editor>()
  const [showWeight, setShowWeight] = useState(false)
  const stage = data.stages.find((s) => includesDate(s, date))
  const program = data.periods.find((p) => includesDate(p, date))
  const workouts = latestFirst(data.workouts),
    measures = latestFirst(data.measurements)
  const dayName = (e: Workout) => data.days.find((d) => d.id === e.dayId)?.name ?? ''
  const currentWorkout = workouts.find((w) => w.date <= date)
  const currentWeight = measures.find((m) => m.date <= date && m.values.weight !== undefined)
  const dayWorkouts = workouts.filter((w) => w.date === date),
    dayMeasures = measures.filter((m) => m.date === date)
  const recovery = data.recovery.find((r) => r.date === date)
  const month = date.slice(0, 7)
  const dates = [
    ...new Set(
      [...workouts, ...measures, ...data.recovery].map((e) => e.date).filter((d) => d.startsWith(month)),
    ),
  ]
    .sort()
    .reverse()
  const summary = [
    ['Этап питания', stage ? stageLabels[stage.stage] + ' · ' + stage.weight + ' кг' : 'Этап не выбран'],
    ['Программа', data.programs.find((p) => p.id === program?.programId)?.name ?? 'Программа не выбрана'],
    [
      'Последняя тренировка',
      currentWorkout
        ? dayName(currentWorkout) + ' · ' + formatDate(currentWorkout.date, true)
        : 'Пока нет тренировок',
    ],
  ]
  return (
    <>
      <div className="page-top">
        <h1>Дневник</h1>
        <div className="actions links">
          <Link to={'/progress?to=' + date}>Прогресс</Link>
          <Link to={'/recovery?date=' + date}>Восстановление</Link>
        </div>
      </div>
      <section>
        <h2>Сводка на {formatDate(date)}</h2>
        <dl className="summary">
          {summary.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <div className="weight-card">
            <dt>
              <button
                type="button"
                className="weight-toggle"
                aria-expanded={showWeight}
                aria-controls="weight-history"
                onClick={() => setShowWeight(!showWeight)}
              >
                Вес<span className="sr-only"> · график веса</span>
                <span className="weight-chevron" aria-hidden="true" />
              </button>
            </dt>
            <dd>
              {currentWeight
                ? formatNumber(currentWeight.values.weight!) + ' кг · ' + formatDate(currentWeight.date, true)
                : 'Пока нет замеров'}
            </dd>
          </div>
        </dl>
        <div id="weight-history" hidden={!showWeight}>
          {showWeight && <WeightHistory key={date} to={date} revision={data.revision} />}
        </div>
      </section>
      <div className="columns calendar-layout">
        <Calendar
          today={data.today}
          date={date}
          marked={new Set(dates)}
          onSelect={(date) => setParams({ date })}
        />
        <section className="panel">
          <h2>Записи за {formatDate(date, true)}</h2>
          <div className="actions">
            <Button onClick={() => setEditor({ kind: 'workout' })}>Отметить тренировку</Button>
            <Button variant="default" onClick={() => setEditor({ kind: 'measurement' })}>
              Добавить замер
            </Button>
          </div>
          {!dayWorkouts.length && !dayMeasures.length && !recovery && (
            <p className="empty">На эту дату записей нет.</p>
          )}
          <ul className="rows">
            {dayWorkouts.map((w) => (
              <li key={w.id}>
                <div>
                  <strong>{dayName(w)}</strong>
                  {w.rating !== null && ' · ' + w.rating + '/10'}
                  {w.note && <p>{w.note}</p>}
                  <Link
                    to={
                      '/programs/' +
                      data.days.find((d) => d.id === w.dayId)?.programId +
                      '?version=' +
                      (w.versionId ?? 'template') +
                      '&day=' +
                      w.dayId
                    }
                  >
                    План тренировки
                  </Link>
                </div>
                <button className="text-action" onClick={() => setEditor({ kind: 'workout', entry: w })}>
                  Изменить
                </button>
              </li>
            ))}
            {dayMeasures.map((m) => (
              <li key={m.id}>
                {m.values.weight !== undefined ? (
                  <strong>{formatValues(m)}</strong>
                ) : (
                  <details>
                    <summary>Обхваты · {Object.keys(m.values).length}</summary>
                    <p>{formatValues(m)}</p>
                  </details>
                )}
                <button className="text-action" onClick={() => setEditor({ kind: 'measurement', entry: m })}>
                  Изменить
                </button>
              </li>
            ))}
            {recovery && (
              <li>
                <Link to={'/recovery?date=' + date}>Восстановление</Link>
              </li>
            )}
          </ul>
        </section>
      </div>
      <section>
        <h2>История месяца</h2>
        {!dates.length ? (
          <p className="empty">В этом месяце записей нет.</p>
        ) : (
          <ul className="rows">
            {dates.map((d) => (
              <li key={d}>
                <Link to={'/?date=' + d}>{formatDate(d, true)}</Link>
                <span>
                  {[
                    ...workouts.filter((w) => w.date === d).map(dayName),
                    ...measures
                      .filter((m) => m.date === d)
                      .map((m) =>
                        m.values.weight === undefined ? 'Обхваты' : formatNumber(m.values.weight) + ' кг',
                      ),
                    ...data.recovery.filter((e) => e.date === d).map(() => 'Восстановление'),
                  ].join(' · ')}
                </span>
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
