import { EditButton } from '../components/EditButton'
import { Picker } from '../components/Picker'
import { useEffect, useMemo, useState } from 'react'
import { median } from '../../shared/metrics'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Checkbox, Textarea, TextInput } from '@mantine/core'
import { Calendar } from '../components/Calendar'
import { ArchivePanel } from '../components/ArchivePanel'
import { RecoveryGraph, type RecoveryPoint } from '../components/RecoveryGraph'
import { Form, Field, DayField, Dialog, str, optional, maybeNum, useIdForEntry } from '../components/Forms'
import { isDesktop, useDiary, useMutation, useStore } from '../store'
import { formatDate, isDate } from '../dates'
import { SHORT_NOTE_MAX_LENGTH, displaySupplementDose, storedSupplementDose, supplementUnitLabels, supplementArchived, supplementCovers, type DisplaySupplementDose, type Habit, type Recovery } from '../domain'
const doseFormatter = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 16 })
const doseLabel = (habit: Habit) => {
  const { dose, unit } = displaySupplementDose(habit)
  return dose === null ? habit.name : `${habit.name} · ${doseFormatter.format(dose)} ${supplementUnitLabels[unit]}`
}

function HabitEditor({ habit, anchor, close }: { habit?: Habit; anchor: HTMLElement; close: () => void }) {
  const id = useIdForEntry(habit?.id),
    mutate = useMutation()
  const { today, profile } = useDiary()
  const displayed = habit ? displaySupplementDose(habit) : { dose: null, unit: 'g' as const }
  const [unit, setUnit] = useState<DisplaySupplementDose['unit']>(displayed.unit)
  const [start, setStart] = useState(habit ? (habit.start ?? '') : today)
  return (
    <Dialog title={habit ? 'Изменить добавку' : 'Добавить добавку'} close={close} anchor={anchor}>
      <Form
        remove={habit ? async () => {
          await mutate({ kind: 'supplement-delete', id })
          close()
        } : undefined}
        secondary={habit && !supplementArchived(habit, today) && (!habit.start || habit.start <= today) ? {
          label: 'В архив',
          run: async () => {
            await mutate({ kind: 'supplement-archive', id })
            close()
          },
        } : undefined}
        submit={async (f) => {
          const dose = maybeNum(f, 'dose')
          await mutate({
            kind: 'habit',
            entry: {
              id,
              name: str(f, 'name'),
              kind: 'supplement',
              archived: Boolean(habit?.archived) && !habit?.end,
              ...storedSupplementDose({ dose, unit }),
              autoMark: f.has('autoMark'),
              start: str(f, 'start'),
              end: optional(f, 'end'),
            },
          })
          close()
        }}
      >
        <TextInput name="name" label="Название" required maxLength={100} defaultValue={habit?.name} />
        <div className="fields pair">
          <Field name="dose" label="Количество" value={displayed.dose} min={0} max={1_000_000} step={unit === 'g' ? 0.001 : 1} />
          <Picker name="unit" label="Единица" value={unit}
            data={Object.entries(supplementUnitLabels).map(([value, label]) => ({ value, label }))}
            onChange={(value) => setUnit(value === 'pcs' || value === 'mg' ? value : 'g')} />
        </div>
        <div className="fields pair">
          <DayField name="start" label="Дата начала" value={start} min={profile?.diaryStartedOn ?? undefined} required onDateChange={setStart} />
          <DayField name="end" label="Дата окончания" value={habit?.end} min={start || undefined} />
        </div>
        <Checkbox name="autoMark" label="Отмечать автоматически" defaultChecked={habit?.autoMark} />
      </Form>
    </Dialog>
  )
}
function SupplementRows({ items, onEdit, archived = false }: {
  items: Habit[]
  onEdit: (habit: Habit, anchor: HTMLElement) => void
  archived?: boolean
}) {
  return (
    <ul className="rows">
      {items.map((habit) => (
        <li key={habit.id}>
          <div>
            <strong className={archived ? 'archive-item-name' : undefined}>{doseLabel(habit)}</strong>
            <p className="muted">
              {habit.start ? formatDate(habit.start) : 'Начало не указано'} ·{' '}
              {habit.end ? formatDate(habit.end) : habit.archived ? 'окончание не указано' : 'по настоящее время'}
            </p>
          </div>
          <EditButton onClick={(e) => onEdit(habit, e.currentTarget)} />
        </li>
      ))}
    </ul>
  )
}
function Day({ date, ready, onDraft }: { date: string; ready: boolean; onDraft: (date?: string) => void }) {
  const d = useDiary()
  const mutate = useMutation(true)
  const entry = d.recovery.find((item) => item.date === date)
  const [reset, setReset] = useState(0)
  const [fieldsChanged, setFieldsChanged] = useState(false)
  const [draftMarks, setDraftMarks] = useState<Record<string, boolean>>({})
  const [draftDoses, setDraftDoses] = useState<Record<string, string>>({})
  const canMark = (habit: Habit) => supplementCovers(habit, date)
  const overrides = useMemo(() => new Map(d.supplementOverrides.filter((item) => item.date === date)
    .map((item) => [item.habit, item])), [d.supplementOverrides, date])
  const supplements = d.habits.filter((habit) => habit.kind === 'supplement' &&
    (canMark(habit) || entry?.checks.includes(habit.id) || overrides.has(habit.id)))
  const initialMark = (habit: Habit) =>
    overrides.get(habit.id)?.taken ?? (entry?.checks.includes(habit.id) || (canMark(habit) && habit.autoMark))
  const quantityForDay = (habit: Habit) => {
    const saved = overrides.get(habit.id)
    return displaySupplementDose(saved?.unit ? { dose: saved.dose, unit: saved.unit } : habit)
  }
  const unitForDay = (habit: Habit) => quantityForDay(habit).unit
  const initialDose = (habit: Habit) => quantityForDay(habit).dose?.toString().replace('.', ',') ?? ''
  const dosesChanged = supplements.some((habit) => canMark(habit) &&
    draftDoses[habit.id] !== undefined && draftDoses[habit.id] !== initialDose(habit))
  const marksChanged = supplements.some((habit) => canMark(habit) &&
    draftMarks[habit.id] !== undefined && draftMarks[habit.id] !== initialMark(habit))
  const dirty = fieldsChanged || marksChanged || dosesChanged
  useEffect(() => {
    if (isDesktop) onDraft(dirty ? date : undefined)
  }, [date, dirty, onDraft])
  return (
    <section className="panel recovery-day" inert={!ready} aria-busy={!ready}>
      <h2>{formatDate(date)}</h2>
      <Form
        reserveRemove
        saveDisabled={!dirty}
        submit={async (f) => {
          const sleep = maybeNum(f, 'sleep'), steps = maybeNum(f, 'steps'), note = str(f, 'note')
          const marks = supplements.filter(canMark).map((habit) => {
            const taken = draftMarks[habit.id] ?? initialMark(habit)
            const unit = unitForDay(habit)
            const raw = (draftDoses[habit.id] ?? initialDose(habit)).trim()
            const dose = raw ? Number(raw.replace(',', '.')) : null
            const quantity = taken || Boolean(overrides.get(habit.id)?.unit) ||
              draftDoses[habit.id] !== undefined ? storedSupplementDose({ dose, unit }) : undefined
            return { id: habit.id, taken, quantity }
          })
          await mutate({ kind: 'recovery', entry: { date, sleep, steps, note, supplementMarks: marks } })
          setFieldsChanged(false)
          setDraftMarks({})
          setDraftDoses({})
        }}
        remove={entry || overrides.size ? async () => {
          await mutate({ kind: 'recovery-delete', date })
          setFieldsChanged(false)
          setDraftMarks({})
          setDraftDoses({})
          setReset((value) => value + 1)
        } : undefined}
      >
        <div key={reset} onChange={(event) => {
          const data = new FormData(event.currentTarget.closest('form')!)
          setFieldsChanged(maybeNum(data, 'sleep') !== (entry?.sleep ?? null) ||
            maybeNum(data, 'steps') !== (entry?.steps ?? null) || str(data, 'note') !== (entry?.note ?? ''))
        }} className="form-body">
          <div className="fields pair">
            <Field label="Сон, ч." name="sleep" min={0} max={24} value={entry?.sleep} />
            <Field label="Шаги, шт." name="steps" min={0} max={200000} step={1} value={entry?.steps} />
          </div>
          {supplements.length > 0 && (
            <fieldset className="fields supplement-checks">
              <legend className="history-title">Добавки</legend>
              {supplements.map((habit) => (
                <div className="supplement-check-row" key={habit.id}>
                  <Checkbox label={habit.name} disabled={!canMark(habit)}
                    checked={draftMarks[habit.id] ?? initialMark(habit)}
                    onChange={(event) => {
                      const taken = event.currentTarget.checked
                      setDraftMarks((current) => ({ ...current, [habit.id]: taken }))
                    }} />
                  <div className="supplement-dose">
                    <Field name={habit.id} ariaLabel={`Количество: ${habit.name}`}
                      min={0} max={1_000_000} step={unitForDay(habit) === 'g' ? 0.001 : 1}
                      text={draftDoses[habit.id] ?? initialDose(habit)} disabled={!canMark(habit)}
                      onTextChange={(value) => setDraftDoses((current) => ({ ...current, [habit.id]: value }))} />
                    <span>{supplementUnitLabels[unitForDay(habit)]}</span>
                  </div>
                </div>
              ))}
            </fieldset>
          )}
          <Textarea name="note" label="Заметка" defaultValue={entry?.note}
            maxLength={Math.max(SHORT_NOTE_MAX_LENGTH, entry?.note?.length ?? 0)} />
        </div>
      </Form>
    </section>
  )
}

const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' })
const fullMonthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const recoveryModes = [
  [true, 'По дням'],
  [false, 'Медиана за месяц'],
] as const

function RecoveryCharts({ entries, date }: { entries: Recovery[]; date: string }) {
  const [daily, setDaily] = useState(true)
  const registered = useDiary().profile?.diaryStartedOn ?? date
  const monthKey = date.slice(0, 7)
  const { sleep, steps } = useMemo(() => {
    const [year, month] = monthKey.split('-').map(Number)
    const result = { sleep: [] as RecoveryPoint[], steps: [] as RecoveryPoint[] }
    const metrics = ['sleep', 'steps'] as const
    if (daily) {
      const dayEntries = new Map(entries.map((entry) => [entry.date, entry]))
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
      for (let day = 1; day <= daysInMonth; day++) {
        const key = monthKey + '-' + String(day).padStart(2, '0')
        if (key < registered) continue
        const entry = dayEntries.get(key)
        const point = { key, label: String(day), description: formatDate(key, true) }
        for (const metric of metrics) result[metric].push({ ...point, value: entry?.[metric] ?? null })
      }
    } else {
      const months = new Map<string, { sleep: number[]; steps: number[] }>()
      for (const entry of entries) {
        const key = entry.date.slice(0, 7)
        let values = months.get(key)
        if (!values) {
          values = { sleep: [], steps: [] }
          months.set(key, values)
        }
        for (const metric of metrics) {
          const value = entry[metric]
          if (value !== null) values[metric].push(value)
        }
      }
      for (let offset = 11; offset >= 0; offset--) {
        const firstDay = new Date(Date.UTC(year, month - 1 - offset, 1))
        const key = firstDay.toISOString().slice(0, 7)
        if (key < registered.slice(0, 7)) continue
        const point = { key, label: monthLabel.format(firstDay), description: fullMonthLabel.format(firstDay) }
        const values = months.get(key)
        for (const metric of metrics) result[metric].push({ ...point, value: values ? median(values[metric]) : null })
      }
    }
    return result
  }, [daily, monthKey, entries, registered])
  return (
    <section className="recovery-charts">
      <div className="page-top">
        <h2>Динамика сна и шагов</h2>
        <div className="switcher" role="group" aria-label="Период восстановления">
          {recoveryModes.map(([mode, label]) => (
            <button key={label} type="button" data-label={label} aria-pressed={mode === daily} onClick={() => setDaily(mode)}>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="columns recovery-graphs">
        <RecoveryGraph label="Сон" points={sleep} unit="ч." daily={daily} />
        <RecoveryGraph label="Шаги" points={steps} unit="шт." daily={daily} />
      </div>
    </section>
  )
}

export function RecoveryPage() {
  const d = useDiary(),
    [params, setParams] = useSearchParams()
  const [draftDate, setDraftDate] = useState<string>()
  const raw = params.get('date') ?? ''
  const hasDate = isDate(raw) && raw <= d.today && raw >= (d.profile?.diaryStartedOn ?? d.today)
  const date = hasDate ? raw : (isDesktop ? draftDate : undefined) ?? d.today
  const { ready } = useStore()
  const [loadedDate, setLoadedDate] = useState(date)
  if (ready && loadedDate !== date) setLoadedDate(date)
  const dataDate = ready ? date : loadedDate
  const [edit, setEdit] = useState<{ habit?: Habit; anchor: HTMLElement }>()
  const marked = useMemo(() => new Set([...d.recovery, ...d.supplementOverrides].map(item => item.date)),
    [d.recovery, d.supplementOverrides])
  const supplements = d.habits.filter((item) => item.kind === 'supplement')
  const current = supplements.filter((item) => !supplementArchived(item, d.today))
  const archived = supplements.filter((item) => supplementArchived(item, d.today))
  const editSupplement = (habit: Habit, anchor: HTMLElement) => setEdit({ habit, anchor })
  return (
    <>
      <Link className="back" to={isDesktop && !hasDate ? '/' : '/?date=' + date}>
        ← Дневник
      </Link>
      <h1>Восстановление</h1>
      <div className="columns calendar-layout recovery-calendar">
        <Calendar
          date={date}
          today={d.today}
          min={d.profile?.diaryStartedOn ?? undefined}
          marked={marked}
          onSelect={(date) => {
            if (date !== dataDate) setDraftDate(undefined)
            setParams(isDesktop && date === d.today ? {} : { date })
          }}
        />
        <Day key={dataDate} date={dataDate} ready={ready} onDraft={setDraftDate} />
      </div>
      <section>
        <div className="page-top">
          <h2 className="history-title">Добавки</h2>
          <Button variant="default" onClick={(e) => setEdit({ anchor: e.currentTarget })}>
            Добавить
          </Button>
        </div>
        {current.length > 0 && <SupplementRows items={current} onEdit={editSupplement} />}
        {archived.length > 0 && (
          <ArchivePanel title="Архив" count={archived.length}>
            <SupplementRows items={archived} onEdit={editSupplement} archived />
          </ArchivePanel>
        )}
      </section>
      <RecoveryCharts entries={d.recovery} date={dataDate} />
      {edit && <HabitEditor habit={edit.habit} anchor={edit.anchor} close={() => setEdit(undefined)} />}
    </>
  )
}
