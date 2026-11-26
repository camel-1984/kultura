import { useState } from 'react'
import { NativeSelect, Textarea } from '@mantine/core'
import type { Measurement, Metric, Workout, Values } from '../domain'
import { metrics } from '../domain'
import { useDiary, useMutation, useLatestValues } from '../store'
import { Dialog, Form, Field, DayField, str, num, maybeNum, useIdForEntry } from './Forms'
import { includesDate } from '../dates'

export function EntryEditor({
  kind,
  date,
  entry,
  anchor,
  close,
  done,
}: {
  kind: 'workout' | 'measurement'
  date: string
  entry?: Workout | Measurement
  anchor: HTMLElement
  close: () => void
  done: (date: string) => void
}) {
  const data = useDiary()
  const mutate = useMutation()
  const id = useIdForEntry(entry?.id)
  const weight = kind === 'measurement'
  const measure = entry && 'values' in entry ? entry : undefined
  const workout = entry && 'dayId' in entry ? entry : undefined
  const [mode, setMode] = useState(measure && measure.values.weight === undefined ? 'girth' : 'weight')
  const [selected, setSelected] = useState(entry?.date ?? date)
  const hints = useLatestValues(selected, entry?.id)
  const period = data.periods.find((p) => includesDate(p, selected))
  const savedDay = workout?.date === selected ? workout.dayId : undefined
  const days = data.days.filter(
    (day) => day.programId === period?.programId || day.id === savedDay,
  )
  return (
    <Dialog
      title={entry ? (weight ? 'Замер' : 'Тренировка') : weight ? 'Добавить замер' : 'Отметить тренировку'}
      close={close}
      anchor={anchor}
    >
      <Form
        saveDisabled={!weight && !days.length}
        remove={
          entry
            ? async () => {
                await mutate({ kind: 'delete', table: weight ? 'measurements' : 'workouts', id })
                close()
              }
            : undefined
        }
        submit={async (f) => {
          const date = str(f, 'date')
          if (weight) {
            const values: Values = {}
            for (const metric of Object.keys(metrics) as Metric[])
              if (str(f, metric)) values[metric] = num(f, metric)
            if (!Object.keys(values).length) throw new Error('Введите хотя бы один обхват.')
            await mutate({ kind: 'measurement', entry: { id, date, values, note: str(f, 'note') } })
          } else
            await mutate({
              kind: 'workout',
              entry: { id, date, dayId: str(f, 'day'), rating: maybeNum(f, 'rating'), note: str(f, 'note') },
            })
          done(date)
        }}
      >
        <DayField value={entry?.date ?? date} onDateChange={setSelected} required />
        {weight ? (
          <>
            {!entry && (
              <div className="switcher" aria-label="Вид замера">
                {[
                  ['weight', 'Масса'],
                  ['girth', 'Обхваты'],
                ].map(([val, label]) => (
                  <button key={val} type="button" aria-pressed={mode === val} onClick={() => setMode(val)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="fields pair">
              {(Object.keys(metrics) as Metric[])
                .filter((k) => (mode === 'weight' ? k === 'weight' : k !== 'weight'))
                .map((k) => {
                  const last = hints[k]
                  return (
                    <Field
                      key={k}
                      name={k}
                      label={metrics[k] + (k === 'weight' ? ', кг' : ', см')}
                      value={measure?.values[k]}
                      required={k === 'weight'}
                      placeholder={last === undefined ? undefined : 'Последний: ' + last}
                    />
                  )
                })}
            </div>
          </>
        ) : (
          <>
            {days.length ? (
              <NativeSelect
                key={period?.programId + ':' + (savedDay ?? '')}
                name="day"
                label="День программы"
                defaultValue={savedDay ?? ''}
                required
              >
                <option value="" disabled>Выберите день</option>
                {days.map((day) => <option key={day.id} value={day.id}>{day.name}</option>)}
              </NativeSelect>
            ) : (
              <p className="muted" role="status">На эту дату программа не выбрана.</p>
            )}
            <Field name="rating" label="Оценка" value={workout?.rating} min={1} max={10} step={1} />
          </>
        )}
        <Textarea
          label="Заметка"
          name="note"
          maxLength={4000}
          defaultValue={entry?.note}
          autosize
          minRows={2}
        />
      </Form>
    </Dialog>
  )
}
