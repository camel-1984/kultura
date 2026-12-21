import { Picker } from './Picker'
import { useEffect, useState } from 'react'
import { Textarea } from '@mantine/core'
import type { Measurement, Metric, Workout, Values } from '../domain'
import { ACCESSORY_ROUTINE_ID, metrics, SHORT_NOTE_MAX_LENGTH } from '../domain'
import { api, useDiary, useMutation } from '../store'
import { Dialog, Form, Field, DayField, str, num, InvalidFields, useIdForEntry } from './Forms'
import { includesDate, isDate } from '../dates'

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
  const secondId = useIdForEntry()
  const weight = kind === 'measurement'
  const measure = entry && 'values' in entry ? entry : undefined
  const workout = entry && 'dayId' in entry ? entry : undefined
  const [rating, setRating] = useState(workout?.rating ?? null)
  const [dayChoice, setDayChoice] = useState<string | null>(workout?.dayId ?? null)
  const [note, setNote] = useState(entry?.note ?? '')
  const [mode, setMode] = useState<'weight' | 'girth'>(
    (measure ? measure.values.weight === undefined : data.measurements.some((m) => m.date === date && m.values.weight !== undefined))
      ? 'girth' : 'weight',
  )
  const [selected, setSelected] = useState(entry?.date ?? date)
  const outsideMonth = weight && !entry && isDate(selected) && selected <= data.today &&
    selected >= (data.profile?.diaryStartedOn ?? '') && selected.slice(0, 7) !== date.slice(0, 7)
  const [lookup, setLookup] = useState<{ date: string; measurements: Measurement[] }>()
  useEffect(() => {
    if (!outsideMonth) return
    const controller = new AbortController()
    void api<{ measurements: Measurement[] }>('state?from=' + selected + '&to=' + selected, undefined, controller.signal)
      .then(({ measurements }) => {
        if (!controller.signal.aborted) setLookup({ date: selected, measurements })
      }).catch(() => {})
    return () => controller.abort()
  }, [outsideMonth, selected])
  const readings = outsideMonth ? (lookup?.date === selected ? lookup.measurements : []) : data.measurements
  const previous: Values = {}
  if (weight && !entry) {
    for (const measurement of readings) {
      if (measurement.date < selected) Object.assign(previous, measurement.values)
    }
  }
  const sameDate = readings.filter((m) => m.date === selected && m.id !== id)
  const unavailable = {
    weight: sameDate.some((m) => m.values.weight !== undefined),
    girth: sameDate.some((m) => m.values.weight === undefined),
  }
  const otherWorkouts = data.workouts.filter((w) => w.date === selected && w.id !== id)
  const regularRecorded = otherWorkouts.some((w) => w.dayId !== ACCESSORY_ROUTINE_ID)
  const accessoryRecorded = otherWorkouts.some((w) => w.dayId === ACCESSORY_ROUTINE_ID)
  const period = data.periods.find((p) => includesDate(p, selected))
  const savedDay = workout?.date === selected ? workout.dayId : undefined
  const days = data.days
    .filter((day) => day.id !== ACCESSORY_ROUTINE_ID &&
      ((day.programId === period?.programId && !day.hidden) || day.id === savedDay))
    .map(({ id, name }) => ({ value: id, label: name, disabled: regularRecorded }))
  const accessory = data.days.find((day) => day.id === ACCESSORY_ROUTINE_ID)
  if (accessory && isDate(selected) && selected >= (data.profile?.diaryStartedOn ?? '') && selected <= data.today) {
    days.push({ value: accessory.id, label: accessory.name, disabled: accessoryRecorded })
  }
  const selectedDay = days.find((day) => day.value === dayChoice && !day.disabled)?.value ?? null
  const accessorySelected = selectedDay === ACCESSORY_ROUTINE_ID
  return (
    <Dialog
      title={entry ? (weight ? 'Замер' : 'Тренировка') : weight ? 'Добавить замер' : 'Отметить тренировку'}
      close={close}
      anchor={anchor}
    >
      <Form
        accentRemove
        saveDisabled={weight ? unavailable[mode] : !selectedDay || (!accessorySelected && rating === null)}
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
            const { weight: mass, ...girth } = values
            const hasGirth = Object.keys(girth).length > 0
            if (mass === undefined && !hasGirth) {
              throw new InvalidFields(mode === 'weight' ? ['weight'] : Object.keys(metrics).filter((metric) => metric !== 'weight'))
            }
            const both = mass !== undefined && hasGirth
            const primary = both ? (mode === 'weight' ? { weight: mass } : girth) : values
            const second = both ? { id: secondId, date, values: mode === 'weight' ? girth : { weight: mass }, note: '' } : undefined
            await mutate({ kind: 'measurement', entry: { id, date, values: primary, note: str(f, 'note') }, second })
          } else if (selectedDay) {
            await mutate({
              kind: 'workout',
              entry: { id, date, dayId: selectedDay, rating: accessorySelected ? null : rating,
                note: accessorySelected ? '' : note },
            })
          }
          done(date)
        }}
      >
        <DayField value={entry?.date ?? date} onDateChange={setSelected} min={data.profile?.diaryStartedOn ?? undefined} max={data.today} required />
        {weight ? (
          <>
            {!entry && (
              <div className="switcher" aria-label="Вид замера">
                {([
                  ['weight', 'Масса'],
                  ['girth', 'Обхваты'],
                ] as const).map(([val, label]) => (
                  <button key={val} type="button" data-label={label} aria-pressed={mode === val}
                    disabled={unavailable[val]} onClick={() => setMode(val)}>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
            {(['weight', 'girth'] as const).map((tab) => (
              (!entry || mode === tab) && (
                <div key={tab} className="fields pair" style={mode === tab ? undefined : { display: 'none' }}
                  onInvalid={() => setMode(tab)}>
                  {(Object.keys(metrics) as Metric[])
                    .filter((k) => (tab === 'weight') === (k === 'weight'))
                    .map((k) => (
                      <Field
                        key={k}
                        name={k}
                        label={metrics[k] + (k === 'weight' ? ', кг' : ', см')}
                        value={measure?.values[k]}
                        placeholder={previous[k]?.toString().replace('.', ',')}
                        required={Boolean(entry) && k === 'weight'}
                        max={k === 'weight' ? 1000 : 500}
                      />
                    ))}
                </div>
              )
            ))}
          </>
        ) : (
          <>
            {days.length ? (
              <Picker
                name="day"
                label="День программы"
                value={selectedDay}
                onChange={setDayChoice}
                data={days}
                required
              />
            ) : null}
            {!accessorySelected && <fieldset className="workout-rating">
              <legend>Оценка<span aria-hidden="true"> *</span></legend>
              <div className="workout-rating-options">
                {[1, 2, 3, 4].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={rating === value}
                    onClick={() => setRating(rating === value ? null : value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </fieldset>}
          </>
        )}
        {!accessorySelected && <Textarea
          label="Заметка"
          name="note"
          maxLength={Math.max(SHORT_NOTE_MAX_LENGTH, entry?.note?.length ?? 0)}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
          autosize
          minRows={2}
        />}
      </Form>
    </Dialog>
  )
}
