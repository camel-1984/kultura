import { Picker } from './Picker'
import { useState } from 'react'
import { Checkbox, TextInput } from '@mantine/core'
import { useDiary, useMutation } from '../store'
import { Dialog, Form, Field, DayField, str, num, optional, maybeNum, InvalidFields, useIdForEntry } from './Forms'
import { includesDate } from '../dates'
import { stageLabels, type NutritionStage, type ProgramPeriod, type Stage } from '../domain'

import { parseTrainingRange } from '../../shared/training-frequency'

type PeriodEditorProps = {
  choice: string
  anchor: HTMLElement
  close: () => void
} & (
  | { kind: 'stage'; entry?: NutritionStage }
  | { kind: 'period'; entry?: ProgramPeriod; draft?: { edits: Record<string, string>; clear: () => void } }
)
export function PeriodEditor(props: PeriodEditorProps) {
  const { kind, choice, entry, anchor, close } = props
  const draft = props.kind === 'period' ? props.draft : undefined
  const d = useDiary(),
    mutate = useMutation(),
    id = useIdForEntry(entry?.id)
  const [selected, setSelected] = useState(choice)
  const hasHistory = (kind === 'stage' ? d.stages : d.periods).length > 0
  const initialStart = entry?.start ?? (hasHistory ? d.today : d.profile?.diaryStartedOn ?? d.today)
  const [start, setStart] = useState(initialStart)
  const stage = kind === 'stage'
  const s = entry && 'stage' in entry ? entry : undefined,
    p = entry && 'programId' in entry ? entry : undefined
  const active = stage && d.stages.find(
    (e) => e.id !== id && !e.end && e.start < start && includesDate(e, start),
  )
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
          if (dates.end && dates.end < dates.start) throw new InvalidFields(['end'])
          if (stage && str(f, 'targetDate') < dates.start)
            throw new InvalidFields(['targetDate'])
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
          else {
            const days = parseTrainingRange(str(f, 'days'), 7)
            const minutes = parseTrainingRange(str(f, 'minutes'), 1440)
            if (!days || !minutes) throw new InvalidFields([...(days ? [] : ['days']), ...(minutes ? [] : ['minutes'])])
            await mutate({
              kind: 'period',
              entry: { ...dates, programId: selected, days, minutes },
              edits: draft?.edits,
            })
            draft?.clear()
          }
          close()
        }}
      >
        <Picker
          label={stage ? 'Этап' : 'Программа'}
          value={selected}
          disabled={Boolean(draft)}
          onChange={(value) => { if (value) setSelected(value) }}
          data={
            stage
              ? d.options.map((value) => ({ value, label: stageLabels[value] }))
              : d.programs.filter((p) => !p.hidden || p.id === selected).map((p) => ({ value: p.id, label: p.name }))
          }
        />
        <div className="fields pair">
          <DayField
            name="start"
            label="Дата начала"
            value={initialStart}
            min={d.profile?.diaryStartedOn ?? undefined}
            onDateChange={setStart}
            required
          />
          <DayField name="end" label="Дата окончания" value={entry?.end} min={start} />
        </div>
        {active && (
          <Checkbox key={active.id} name="close" label="Завершить предыдущий этап накануне" />
        )}
        {stage ? (
          <>
            <div className="fields pair">
              <Field name="weight" label="Целевая масса, кг" value={s?.weight} required />
              <Field name="fat" label="Целевой жир, %" min={1} max={100} value={s?.fat} />
              <DayField name="targetDate" label="Желаемая дата" value={s?.targetDate} min={start} required />
              <Field
                name="weeklyRate"
                label="Темп изменения, кг/нед."
                value={s?.weeklyRate}
                min={-20}
                max={20}
                step={0.01}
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
            <TextInput name="days" label="Дней в неделю" maxLength={16} defaultValue={p?.days} required />
            <TextInput name="minutes" label="Длительность, мин." maxLength={16} defaultValue={p?.minutes} required />
          </div>
        )}
      </Form>
    </Dialog>
  )
}
