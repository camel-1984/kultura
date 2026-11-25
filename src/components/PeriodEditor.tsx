import { useState } from 'react'
import { Checkbox, Button, NativeSelect } from '@mantine/core'
import { useDiary, useMutation, useLatestValues } from '../store'
import { Confirm, Dialog, Form, Field, DayField, str, num, optional, maybeNum, useIdForEntry } from './Forms'
import { includesDate, formatDate } from '../dates'
import { stageLabels, type NutritionStage, type ProgramPeriod, type Stage } from '../domain'

export type PeriodEditorProps = {
  kind: 'stage' | 'period'
  choice: string
  entry?: NutritionStage | ProgramPeriod
  close: () => void
}
export function PeriodEditor({ kind, choice, entry, close }: PeriodEditorProps) {
  const d = useDiary(),
    mutate = useMutation(),
    id = useIdForEntry(entry?.id)
  const [confirm, setConfirm] = useState(false)
  const [selected, setSelected] = useState(choice)
  const [start, setStart] = useState(entry?.start ?? d.today)
  const stage = kind === 'stage'
  const s = entry && 'stage' in entry ? entry : undefined,
    p = entry && 'programId' in entry ? entry : undefined
  const active = (stage ? d.stages : d.periods).find(
    (e) => e.id !== id && !e.end && e.start < start && includesDate(e, start),
  )
  const profile = d.profile!
  const last = useLatestValues(start).weight
  const [suggest, setSuggest] = useState<{ kcal: number; protein: number; fatGrams: number; carbs: number }>()
  function calculate() {
    if (!last || !profile.sex) return
    const w = last
    const age =
      Number(start.slice(0, 4)) -
      Number(profile.birth.slice(0, 4)) -
      (start.slice(5) < profile.birth.slice(5) ? 1 : 0)
    const bmr = 10 * w + 6.25 * profile.height - 5 * age + (profile.sex === 'male' ? 5 : -161)
    const kcal =
      Math.round((bmr * 1.5 + (selected === 'gain' ? 250 : selected === 'cut' ? -250 : 0)) / 10) * 10
    const protein = Math.round(1.8 * w),
      fatGrams = Math.round(0.9 * w)
    setSuggest({
      kcal,
      protein,
      fatGrams,
      carbs: Math.max(0, Math.round((kcal - 4 * protein - 9 * fatGrams) / 4)),
    })
  }
  const label = stage ? 'этап' : 'период'
  if (confirm)
    return (
      <Confirm
        title={'Удалить ' + label + ' с ' + formatDate(entry!.start) + '?'}
        close={() => setConfirm(false)}
        action={async () => {
          await mutate({ kind: 'delete', table: stage ? 'stages' : 'periods', id })
          close()
        }}
      />
    )
  return (
    <Dialog title={stage ? 'Этап питания' : 'Период программы'} close={close}>
      <Form
        extra={
          entry && (
            <Button variant="subtle" color="red" onClick={() => setConfirm(true)}>
              Удалить…
            </Button>
          )
        }
        submit={async (f) => {
          const dates = { id, start: str(f, 'start'), end: optional(f, 'end') },
            endPrevious = f.get('close') === 'on'
          if (dates.end && dates.end < dates.start) throw new Error('Дата окончания раньше начала периода.')
          if (stage && optional(f, 'targetDate') && str(f, 'targetDate') < dates.start)
            throw new Error('Желаемая дата должна быть не раньше начала этапа.')
          if (stage)
            await mutate({
              kind: 'stage',
              close: endPrevious,
              entry: {
                ...dates,
                stage: selected as Stage,
                weight: num(f, 'weight'),
                fat: maybeNum(f, 'fat'),
                targetDate: optional(f, 'targetDate'),
                kcal: num(f, 'kcal'),
                protein: num(f, 'protein'),
                fatGrams: num(f, 'fatGrams'),
                carbs: num(f, 'carbs'),
              },
            })
          else
            await mutate({
              kind: 'period',
              close: endPrevious,
              entry: { ...dates, programId: selected, days: num(f, 'days'), minutes: num(f, 'minutes') },
            })
          close()
        }}
      >
        <NativeSelect
          label={stage ? 'Этап' : 'Программа'}
          value={selected}
          onChange={(e) => setSelected(e.currentTarget.value)}
          data={
            stage
              ? d.options.map((value) => ({ value, label: stageLabels[value] }))
              : d.programs.map((p) => ({ value: p.id, label: p.name }))
          }
        />
        <div className="fields pair">
          <label className="native-label">
            Дата начала
            <input
              type="date"
              name="start"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <DayField name="end" label="Дата окончания" value={entry?.end} />
        </div>
        {active && (
          <Checkbox key={active.id} name="close" label={'Завершить предыдущий ' + label + ' накануне'} />
        )}
        {stage ? (
          <>
            <div className="fields pair">
              <Field name="weight" label="Целевой вес, кг" value={s?.weight} required />
              <Field name="fat" label="Целевой жир, %" min={1} max={100} value={s?.fat} />
              <DayField name="targetDate" label="Желаемая дата" value={s?.targetDate} />
            </div>
            <h3>Суточная цель</h3>
            {profile.sex && last && (
              <div>
                <button type="button" className="text-action" onClick={calculate}>
                  Рассчитать ориентир
                </button>
                {suggest && (
                  <p className="muted">
                    Формула Миффлина и Сан Жеора × 1,5.{' '}
                    {selected === 'gain'
                      ? '+250 ккал для набора.'
                      : selected === 'cut'
                        ? '−250 ккал для сушки.'
                        : 'Поддержание без поправки.'}{' '}
                    Белок 1,8 и жир 0,9 г/кг.
                  </p>
                )}
              </div>
            )}
            <div className="fields pair" key={JSON.stringify(suggest)}>
              {(
                [
                  ['kcal', 'Энергия, ккал', 20000],
                  ['protein', 'Белки, г', 2000],
                  ['fatGrams', 'Жиры, г', 2000],
                  ['carbs', 'Углеводы, г', 4000],
                ] as const
              ).map(([k, label, max]) => (
                <Field
                  key={k}
                  name={k}
                  label={label}
                  value={suggest?.[k] ?? s?.[k]}
                  step={1}
                  min={k === 'kcal' ? 1 : 0}
                  max={max}
                  required
                />
              ))}
            </div>
          </>
        ) : (
          <div className="fields pair">
            <Field name="days" label="Дней в неделю" min={1} max={7} step={1} value={p?.days} required />
            <Field
              name="minutes"
              label="Длительность, мин"
              min={1}
              max={1440}
              step={1}
              value={p?.minutes}
              required
            />
          </div>
        )}
      </Form>
    </Dialog>
  )
}
