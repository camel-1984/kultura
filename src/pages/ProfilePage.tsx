import { useState } from 'react'
import { Chronology } from '../components/Chronology'
import { Button, NativeSelect } from '@mantine/core'
import { recordExercises, type PersonalRecord } from '../domain'
import { formatDate, formatNumber } from '../dates'
import { useDiary, useMutation, useStore } from '../store'
import { Dialog, Form, Field, DayField, str, num, optional, useIdForEntry } from '../components/Forms'
function RecordEditor({ record, anchor, close }: { record?: PersonalRecord; anchor: HTMLElement; close: () => void }) {
  const id = useIdForEntry(record?.id),
    mutate = useMutation()
  return (
    <Dialog title="Личный рекорд" anchor={anchor} close={close}>
      <Form
        submit={async (f) => {
          const name = recordExercises.find((exercise) => exercise === str(f, 'name'))
          if (!name) throw new Error('Выберите упражнение.')
          await mutate({
            kind: 'record',
            entry: { id, name, weight: num(f, 'weight'), reps: num(f, 'reps'), date: optional(f, 'date') },
          })
          close()
        }}
        remove={
          record
            ? async () => {
                await mutate({ kind: 'delete', table: 'records', id })
                close()
              }
            : undefined
        }
      >
        <NativeSelect name="name" label="Упражнение" required
          defaultValue={recordExercises.some((exercise) => exercise === record?.name) ? record?.name : ''}>
          <option value="" disabled>Выберите упражнение</option>
          {recordExercises.map((exercise) => <option key={exercise}>{exercise}</option>)}
        </NativeSelect>
        <div className="fields pair">
          <Field name="weight" label="Масса, кг" value={record?.weight} required />
          <Field name="reps" label="Повторения" value={record?.reps} min={1} max={1000} step={1} required />
        </div>
        <DayField label="Дата рекорда" value={record?.date} />
      </Form>
    </Dialog>
  )
}
export default function ProfilePage() {
  const d = useDiary(),
    { logout } = useStore(),
    p = d.profile!
  const [edit, setEdit] = useState<{ record?: PersonalRecord; anchor: HTMLElement }>(),
    [error, setError] = useState('')
  const weight = d.latestWeight
  const age =
    Number(d.today.slice(0, 4)) - Number(p.birth.slice(0, 4)) -
    Number(d.today.slice(5) < p.birth.slice(5))
  return (
    <>
      <div className="page-top">
        <h1>Профиль</h1>
        <div className="actions">
          <Button variant="default" onClick={(e) => setEdit({ anchor: e.currentTarget })}>
            Добавить рекорд
          </Button>
          <Button variant="default" onClick={() => void logout().catch((e) => setError(e.message))}>
            Выйти
          </Button>
        </div>
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
      <section className="panel">
        <h2>{p.name}</h2>
        <dl className="summary summary-large-values">
          <div>
            <dt>Масса</dt>
            <dd>{weight === null ? 'Нет замеров' : formatNumber(weight) + ' кг'}</dd>
          </div>
          <div>
            <dt>Рост</dt>
            <dd>{formatNumber(p.height)} см</dd>
          </div>
          <div>
            <dt>Возраст</dt>
            <dd>{age}</dd>
          </div>
          <div>
            <dt>Зарегистрирован</dt>
            <dd>{p.diaryStartedOn ? formatDate(p.diaryStartedOn) : 'Дата неизвестна'}</dd>
          </div>
        </dl>
      </section>
      <section>
        <h2 className="history-title">История рекордов</h2>
        {!d.records.length && <p className="empty">Рекордов пока нет.</p>}
        <ul className="rows">
          {d.records.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.name}</strong> · {formatNumber(r.weight)} кг
                {r.reps !== null && <> <span className="record-times">×</span> {r.reps}</>}
                {r.date && ' · ' + formatDate(r.date)}
              </div>
              <button className="text-action" onClick={(e) => setEdit({ record: r, anchor: e.currentTarget })}>
                Изменить
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Chronology />
      {edit && <RecordEditor record={edit.record} anchor={edit.anchor} close={() => setEdit(undefined)} />}
    </>
  )
}
