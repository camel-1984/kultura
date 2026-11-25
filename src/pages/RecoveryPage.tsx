import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Checkbox, NativeSelect, Textarea, TextInput } from '@mantine/core'
import { Calendar } from '../components/Calendar'
import { Form, Field, Confirm, Dialog, str, maybeNum, useIdForEntry } from '../components/Forms'
import { useDiary, useMutation } from '../store'
import { formatDate, isDate } from '../dates'
import type { Habit } from '../domain'
function HabitEditor({ habit, close }: { habit?: Habit; close: () => void }) {
  const id = useIdForEntry(habit?.id),
    mutate = useMutation()
  return (
    <Dialog title={habit ? 'Изменить привычку' : 'Добавить привычку или добавку'} close={close}>
      <Form
        submit={async (f) => {
          await mutate({
            kind: 'habit',
            entry: {
              id,
              name: str(f, 'name'),
              kind: str(f, 'kind') as Habit['kind'],
              archived: f.has('archived'),
            },
          })
          close()
        }}
      >
        <TextInput name="name" label="Название" required maxLength={100} defaultValue={habit?.name} />
        <NativeSelect
          name="kind"
          label="Вид"
          data={[
            { value: 'habit', label: 'Привычка' },
            { value: 'supplement', label: 'Добавка' },
          ]}
          defaultValue={habit?.kind}
        />
        {habit && <Checkbox name="archived" label="В архиве" defaultChecked={habit.archived} />}
      </Form>
    </Dialog>
  )
}
function Day({ date }: { date: string }) {
  const [draftKey, setDraftKey] = useState<string | null>(null)
  const dirty = draftKey !== null
  const d = useDiary(),
    mutate = useMutation(!dirty),
    e = d.recovery.find((e) => e.date === date)
  const [saved, setSaved] = useState(false),
    [confirm, setConfirm] = useState(false)
  return (
    <section className="panel">
      <h2>{formatDate(date)}</h2>
      <Form
        key={draftKey ?? JSON.stringify(e ?? null)}
        submit={async (f) => {
          const checks = f.getAll('checks').map(String),
            sleep = maybeNum(f, 'sleep'),
            walk = maybeNum(f, 'walk'),
            note = str(f, 'note')
          if (sleep === null && walk === null && !note && !checks.length)
            throw new Error('Добавьте показатель, отметку или заметку.')
          await mutate({ kind: 'recovery', entry: { date, sleep, walk, note, checks } })
          setDraftKey(null)
          setSaved(true)
        }}
        extra={
          e && (
            <Button color="red" variant="subtle" onClick={() => setConfirm(true)}>
              Удалить…
            </Button>
          )
        }
      >
        <div
          onChange={() => {
            setDraftKey((key) => key ?? JSON.stringify(e ?? null))
            setSaved(false)
          }}
          className="form-body"
        >
          <div className="fields pair">
            <Field label="Сон, ч" name="sleep" min={0} max={24} value={e?.sleep} />
            <Field label="Прогулка, мин" name="walk" min={0} max={1440} step={1} value={e?.walk} />
          </div>
          {(['habit', 'supplement'] as const).map((kind) => {
            const items = d.habits.filter((h) => h.kind === kind && (!h.archived || e?.checks.includes(h.id)))
            return (
              items.length > 0 && (
                <fieldset className="fields" key={kind}>
                  <legend>{kind === 'habit' ? 'Привычки' : 'Добавки'}</legend>
                  {items.map((h) => (
                    <Checkbox
                      key={h.id}
                      name="checks"
                      value={h.id}
                      label={h.name}
                      defaultChecked={e?.checks.includes(h.id)}
                    />
                  ))}
                </fieldset>
              )
            )
          })}
          <Textarea name="note" label="Заметка" defaultValue={e?.note} maxLength={4000} />
        </div>
      </Form>
      {saved && <p role="status">Сохранено</p>}
      {confirm && (
        <Confirm
          title={'Удалить восстановление за ' + formatDate(date) + '?'}
          close={() => setConfirm(false)}
          action={async () => {
            await mutate({ kind: 'recovery-delete', date })
            setSaved(false)
            setDraftKey(null)
            setConfirm(false)
          }}
        />
      )}
    </section>
  )
}
export function RecoveryPage() {
  const d = useDiary(),
    [params, setParams] = useSearchParams()
  const raw = params.get('date') ?? '',
    date = isDate(raw) ? raw : d.today
  const [edit, setEdit] = useState<{ habit?: Habit }>()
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
          marked={new Set(d.recovery.map((r) => r.date))}
          onSelect={(date) => setParams({ date })}
        />
        <Day key={date} date={date} />
      </div>
      <section>
        <div className="page-top">
          <h2>Привычки и добавки</h2>
          <Button variant="default" onClick={() => setEdit({})}>
            Добавить
          </Button>
        </div>
        <ul className="rows">
          {d.habits.map((h) => (
            <li key={h.id}>
              <span>
                {h.name} · {h.kind === 'habit' ? 'привычка' : 'добавка'}
                {h.archived && ' · в архиве'}
              </span>
              <button className="text-action" onClick={() => setEdit({ habit: h })}>
                Изменить
              </button>
            </li>
          ))}
        </ul>
      </section>
      {edit && <HabitEditor habit={edit.habit} close={() => setEdit(undefined)} />}
    </>
  )
}
