import { useState } from 'react'
import { median } from '../../shared/metrics'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Checkbox, Textarea, TextInput } from '@mantine/core'
import { Calendar } from '../components/Calendar'
import { ArchivePanel } from '../components/ArchivePanel'
import { RecoveryGraph, type RecoveryPoint } from '../components/RecoveryGraph'
import { Form, Field, DayField, Dialog, str, optional, maybeNum, useIdForEntry } from '../components/Forms'
import { useDiary, useMutation } from '../store'
import { formatDate, isDate } from '../dates'
import { supplementArchived, supplementCovers, type Habit, type Recovery } from '../domain'
function HabitEditor({ habit, anchor, close }: { habit?: Habit; anchor: HTMLElement; close: () => void }) {
  const id = useIdForEntry(habit?.id),
    mutate = useMutation()
  const { today } = useDiary()
  const [start, setStart] = useState(habit ? (habit.start ?? '') : today)
  return (
    <Dialog title={habit ? 'Изменить добавку' : 'Добавить добавку'} close={close} anchor={anchor}>
      <Form
        remove={habit ? async () => {
          await mutate({ kind: 'supplement-delete', id })
          close()
        } : undefined}
        submit={async (f) => {
          await mutate({
            kind: 'habit',
            entry: {
              id,
              name: str(f, 'name'),
              kind: 'supplement',
              archived: f.has('archived'),
              start: str(f, 'start'),
              end: optional(f, 'end'),
            },
          })
          close()
        }}
      >
        <TextInput name="name" label="Название" required maxLength={100} defaultValue={habit?.name} />
        <div className="fields pair">
          <DayField name="start" label="Дата начала" value={start} required onDateChange={setStart} />
          <DayField name="end" label="Дата окончания" value={habit?.end} min={start || undefined} />
        </div>
        {habit && !supplementArchived(habit, today) && start <= today && (
          <Checkbox name="archived" label="В архив с сегодняшней датой" />
        )}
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
            <strong className={archived ? 'archive-item-name' : undefined}>{habit.name}</strong>
            <p className="muted">
              {habit.start ? formatDate(habit.start) : 'Начало не указано'} ·{' '}
              {habit.end ? formatDate(habit.end) : habit.archived ? 'окончание не указано' : 'по настоящее время'}
            </p>
          </div>
          {archived ? (
            <Button size="compact-sm" onClick={(e) => onEdit(habit, e.currentTarget)}>Изменить</Button>
          ) : (
            <button className="text-action" onClick={(e) => onEdit(habit, e.currentTarget)}>Изменить</button>
          )}
        </li>
      ))}
    </ul>
  )
}
function Day({ date }: { date: string }) {
  const [draftKey, setDraftKey] = useState<string | null>(null)
  const d = useDiary()
  const mutate = useMutation(true)
  const markSupplement = useMutation(true)
  const entry = d.recovery.find((item) => item.date === date)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState<{ id: string; taken: boolean }>()
  const [markError, setMarkError] = useState('')
  const supplements = d.habits.filter((habit) => habit.kind === 'supplement' &&
    (entry?.checks.includes(habit.id) || (date <= d.today && supplementCovers(habit, date))))
  const overrides = new Map(d.supplementOverrides.filter((item) => item.date === date)
    .map((item) => [item.habit, item.taken]))
  async function setTaken(habit: Habit, taken: boolean) {
    if (pending) return
    setMarkError('')
    setPending({ id: habit.id, taken })
    try {
      await markSupplement({ kind: 'supplement-take', id: habit.id, date, taken })
    } catch (e) {
      setMarkError((e as Error).message)
    } finally {
      setPending(undefined)
    }
  }
  return (
    <section className="panel">
      <h2>{formatDate(date)}</h2>
      <Form
        key={draftKey ?? JSON.stringify(entry ?? null)}
        submit={async (f) => {
          const sleep = maybeNum(f, 'sleep'), steps = maybeNum(f, 'steps'), note = str(f, 'note')
          if (sleep === null && steps === null && !note && !entry)
            throw new Error('Добавьте сон, шаги или заметку.')
          await mutate({ kind: 'recovery', entry: { date, sleep, steps, note } })
          setDraftKey(null)
          setSaved(true)
        }}
        remove={entry ? async () => {
          await mutate({ kind: 'recovery-delete', date })
          setSaved(false)
          setDraftKey(null)
        } : undefined}
      >
        <div onChange={() => {
          setDraftKey((key) => key ?? JSON.stringify(entry ?? null))
          setSaved(false)
        }} className="form-body">
          <div className="fields pair">
            <Field label="Сон, ч" name="sleep" min={0} max={24} value={entry?.sleep} />
            <Field label="Шаги, шт" name="steps" min={0} max={200000} step={1} value={entry?.steps} />
          </div>
          {supplements.length > 0 && (
            <fieldset className="fields" disabled={Boolean(pending)}>
              <legend className="history-title">Добавки</legend>
              {supplements.map((habit) => (
                <Checkbox key={habit.id} label={habit.name}
                  disabled={date > d.today || !supplementCovers(habit, date)}
                  checked={pending?.id === habit.id ? pending.taken : overrides.get(habit.id) ?? true}
                  onChange={(event) => {
                    event.stopPropagation()
                    void setTaken(habit, event.currentTarget.checked)
                  }} />
              ))}
            </fieldset>
          )}
          {markError && <p className="error-line" role="alert">{markError}</p>}
          <Textarea name="note" label="Заметка" defaultValue={entry?.note} maxLength={4000} />
        </div>
      </Form>
      {saved && <p role="status">Сохранено</p>}
    </section>
  )
}

const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' })
const fullMonthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function RecoveryCharts({ entries, date }: { entries: Recovery[]; date: string }) {
  const [daily, setDaily] = useState(true)
  const [year, month] = date.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const dayEntries = new Map(entries.map((entry) => [entry.date, entry]))
  const series = (metric: 'sleep' | 'steps'): RecoveryPoint[] => daily
    ? Array.from({ length: daysInMonth }, (_, i) => {
        const key = date.slice(0, 8) + String(i + 1).padStart(2, '0')
        return { key, label: String(i + 1), description: formatDate(key, true), value: dayEntries.get(key)?.[metric] ?? null }
      })
    : Array.from({ length: 12 }, (_, i) => {
        const firstDay = new Date(Date.UTC(year, month - 12 + i, 1))
        const key = firstDay.toISOString().slice(0, 7)
        const values = entries.flatMap((row) => row.date.startsWith(key) && row[metric] !== null ? [row[metric]] : [])
        return { key, label: monthLabel.format(firstDay), description: fullMonthLabel.format(firstDay), value: median(values) }
      })
  return (
    <section className="recovery-charts">
      <div className="page-top">
        <h2>Динамика сна и шагов</h2>
        <div className="switcher" role="group" aria-label="Период восстановления">
          <button type="button" aria-pressed={daily} onClick={() => setDaily(true)}>По дням</button>
          <button type="button" aria-pressed={!daily} onClick={() => setDaily(false)}>Медиана за месяц</button>
        </div>
      </div>
      <div className="columns recovery-graphs">
        <RecoveryGraph label="Сон" points={series('sleep')} unit="ч" daily={daily} />
        <RecoveryGraph label="Шаги" points={series('steps')} unit="шт" daily={daily} />
      </div>
    </section>
  )
}

export function RecoveryPage() {
  const d = useDiary(),
    [params, setParams] = useSearchParams()
  const raw = params.get('date') ?? '',
    date = isDate(raw) ? raw : d.today
  const [edit, setEdit] = useState<{ habit?: Habit; anchor: HTMLElement }>()
  const supplements = d.habits.filter((item) => item.kind === 'supplement')
  const current = supplements.filter((item) => !supplementArchived(item, d.today))
  const archived = supplements.filter((item) => supplementArchived(item, d.today))
  const editSupplement = (habit: Habit, anchor: HTMLElement) => setEdit({ habit, anchor })
  return (
    <>
      <Link className="back" to={'/?date=' + date}>
        ← Дневник
      </Link>
      <h1>Восстановление</h1>
      <div className="columns calendar-layout">
        <Calendar
          date={date}
          today={d.today}
          marked={new Set([...d.recovery, ...d.supplementOverrides].map((r) => r.date))}
          onSelect={(date) => setParams({ date })}
        />
        <Day key={date} date={date} />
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
      <RecoveryCharts key={date.slice(0, 7)} entries={d.recovery} date={date} />
      {edit && <HabitEditor habit={edit.habit} anchor={edit.anchor} close={() => setEdit(undefined)} />}
    </>
  )
}
