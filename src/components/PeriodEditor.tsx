import { useState } from 'react'
import { Checkbox, NativeSelect } from '@mantine/core'
import { useDiary, useMutation } from '../store'
import { Dialog, Form, Field, DayField, str, num, optional, maybeNum, useIdForEntry } from './Forms'
import { includesDate } from '../dates'
import { stageLabels, type NutritionStage, type ProgramPeriod, type Stage } from '../domain'

type PeriodEditorProps = {
  kind: 'stage' | 'period'
  choice: string
  entry?: NutritionStage | ProgramPeriod
  anchor: HTMLElement
  close: () => void
}
export function PeriodEditor({ kind, choice, entry, anchor, close }: PeriodEditorProps) {
  const d = useDiary(),
    mutate = useMutation(),
    id = useIdForEntry(entry?.id)
  const [selected, setSelected] = useState(choice)
  const [start, setStart] = useState(entry?.start ?? d.today)
  const stage = kind === 'stage'
  const s = entry && 'stage' in entry ? entry : undefined,
    p = entry && 'programId' in entry ? entry : undefined
  const active = (stage ? d.stages : d.periods).find(
    (e) => e.id !== id && !e.end && e.start < start && includesDate(e, start),
  )
  const label = stage ? 'этап' : 'период'
  return (
    <Dialog title={stage ? 'Этап питания' : 'Период программы'} close={close} anchor={anchor}>
      <Form
        remove={
          entry
            ? async () => {
                await mutate({ kind: 'delete', table: stage ? 'stages' : 'periods', id })
                close()
              }
            : undefined
        }
        submit={async (f) => {
          const dates = { id, start: str(f, 'start'), end: optional(f, 'end') },
            endPrevious = f.get('close') === 'on'
          if (dates.end && dates.end < dates.start) throw new Error('Дата окончания раньше начала периода.')
          if (stage && str(f, 'targetDate') < dates.start)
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
                targetDate: str(f, 'targetDate'),
                weeklyRate: num(f, 'weeklyRate'),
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
          <DayField
            name="start"
            label="Дата начала"
            value={entry?.start ?? d.today}
            onDateChange={setStart}
            required
          />
          <DayField name="end" label="Дата окончания" value={entry?.end} />
        </div>
        {active && (
          <Checkbox key={active.id} name="close" label={'Завершить предыдущий ' + label + ' накануне'} />
        )}
        {stage ? (
          <>
            <div className="fields pair">
              <Field name="weight" label="Целевая масса, кг" value={s?.weight} required />
              <Field name="fat" label="Целевой жир, %" min={1} max={100} value={s?.fat} />
              <DayField name="targetDate" label="Желаемая дата" value={s?.targetDate} required />
              <Field
                name="weeklyRate"
                label="Темп изменения, кг/нед."
                value={s?.weeklyRate}
                min={-20}
                max={20}
                step={0.01}
                placeholder="0,3"
                required
              />
            </div>
            <h3>Суточная цель</h3>
            <div className="fields pair">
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
                  value={s?.[k]}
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
