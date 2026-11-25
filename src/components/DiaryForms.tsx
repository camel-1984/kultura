import { useState } from 'react'
import { Button, NativeSelect, Textarea } from '@mantine/core'
import type { Measurement, Metric, Workout, Values } from '../domain'
import { metrics } from '../domain'
import { useDiary, useMutation, useLatestValues } from '../store'
import { Confirm, Dialog, Form, Field, DayField, str, num, maybeNum, useIdForEntry } from './Forms'
import { includesDate, formatDate } from '../dates'

export function EntryEditor({
  kind,
  date,
  entry,
  close,
  done,
}: {
  kind: 'workout' | 'measurement'
  date: string
  entry?: Workout | Measurement
  close: () => void
  done: (date: string) => void
}) {
  const data = useDiary()
  const mutate = useMutation()
  const id = useIdForEntry(entry?.id)
  const [confirm, setConfirm] = useState(false)
  const weight = kind === 'measurement'
  const measure = entry && 'values' in entry ? entry : undefined
  const workout = entry && 'dayId' in entry ? entry : undefined
  const [mode, setMode] = useState(measure && measure.values.weight === undefined ? 'girth' : 'weight')
  const [selected, setSelected] = useState(entry?.date ?? date)
  const hints = useLatestValues(selected, entry?.id)
  const period = data.periods.find((p) => includesDate(p, selected))
  const days = [...data.days].sort(
    (a, b) =>
      Number(b.programId === period?.programId) - Number(a.programId === period?.programId) ||
      a.programId.localeCompare(b.programId) ||
      a.order - b.order,
  )
  const name = weight ? 'замер' : 'тренировку'
  if (confirm)
    return (
      <Confirm
        title={'Удалить ' + name + ' за ' + formatDate(entry!.date) + '?'}
        close={() => setConfirm(false)}
        action={async () => {
          await mutate({ kind: 'delete', table: weight ? 'measurements' : 'workouts', id })
          close()
        }}
      />
    )
  return (
    <Dialog
      title={entry ? (weight ? 'Замер' : 'Тренировка') : weight ? 'Добавить замер' : 'Отметить тренировку'}
      close={close}
    >
      <Form
        extra={
          entry && (
            <Button color="red" variant="subtle" onClick={() => setConfirm(true)}>
              Удалить…
            </Button>
          )
        }
        submit={async (f) => {
          const date = str(f, 'date')
          if (weight) {
            const values: Values = {}
            for (const metric of Object.keys(metrics) as Metric[])
              if (str(f, metric)) values[metric] = num(f, metric)
            if (!Object.keys(values).length) throw new Error('Введите хотя бы один обхват.')
            await mutate({ kind: 'measurement', entry: { id, date, values } })
          } else
            await mutate({
              kind: 'workout',
              entry: { id, date, dayId: str(f, 'day'), rating: maybeNum(f, 'rating'), note: str(f, 'note') },
            })
          done(date)
        }}
      >
        <div onChange={(e) => setSelected((e.target as HTMLInputElement).value)}>
          <DayField value={entry?.date ?? date} required />
        </div>
        {weight ? (
          <>
            {!entry && (
              <div className="switcher" aria-label="Вид замера">
                {[
                  ['weight', 'Вес'],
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
            <NativeSelect
              key={workout?.id ?? period?.programId ?? 'all'}
              name="day"
              label="День программы"
              defaultValue={workout?.dayId}
              required
              data={days.map((d) => ({
                value: d.id,
                label: data.programs.find((p) => p.id === d.programId)?.name + ' · ' + d.name,
              }))}
            />
            <Field name="rating" label="Самооценка, 1–10" value={workout?.rating} min={1} max={10} step={1} />
            <Textarea
              label="Заметка"
              name="note"
              maxLength={4000}
              defaultValue={workout?.note}
              autosize
              minRows={2}
            />
          </>
        )}
      </Form>
    </Dialog>
  )
}
