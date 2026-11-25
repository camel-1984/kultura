import { useState } from 'react'
import { Button, TextInput } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { PersonalRecord } from '../domain'
import { formatDate } from '../dates'
import { useDiary, useMutation, useStore } from '../store'
import {
  Confirm,
  Dialog,
  Form,
  Field,
  DayField,
  str,
  num,
  optional,
  useIdForEntry,
} from '../components/Forms'
import type { Change } from '../../server/validation'
function RecordEditor({ record, close }: { record?: PersonalRecord; close: () => void }) {
  const id = useIdForEntry(record?.id),
    mutate = useMutation(),
    [confirm, setConfirm] = useState(false)
  if (confirm)
    return (
      <Confirm
        title={'Удалить рекорд «' + record!.name + '»?'}
        close={() => setConfirm(false)}
        action={async () => {
          await mutate({ kind: 'delete', table: 'records', id })
          close()
        }}
      />
    )
  return (
    <Dialog title="Личный рекорд" close={close}>
      <Form
        submit={async (f) => {
          await mutate({
            kind: 'record',
            entry: { id, name: str(f, 'name'), weight: num(f, 'weight'), date: optional(f, 'date') },
          })
          close()
        }}
        extra={
          record && (
            <Button variant="subtle" color="red" onClick={() => setConfirm(true)}>
              Удалить…
            </Button>
          )
        }
      >
        <TextInput name="name" label="Упражнение" defaultValue={record?.name} maxLength={100} required />
        <Field name="weight" label="Вес, кг" value={record?.weight} required />
        <DayField label="Дата рекорда" value={record?.date} />
      </Form>
    </Dialog>
  )
}
function Backup() {
  const [file, setFile] = useState<File>(),
    [status, setStatus] = useState(''),
    mutate = useMutation(!file)
  return (
    <section>
      <h2>Резервная копия</h2>
      <div className="actions">
        <Button component="a" href="/api/backup" download variant="default">
          Скачать JSON
        </Button>
        <label className="file-button">
          Восстановить из JSON
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              setFile(e.target.files?.[0])
              e.target.value = ''
              setStatus('')
            }}
          />
        </label>
      </div>
      {file && (
        <Confirm
          title={'Заменить историю данными из «' + file.name + '»?'}
          label="Восстановить"
          close={() => setFile(undefined)}
          action={async () => {
            if (file.size > 24 * 1024 * 1024) throw new Error('Файл больше 24 МБ.')
            let backup: Extract<Change, { kind: 'restore' }>['backup']
            try {
              backup = JSON.parse(await file.text())
            } catch {
              throw new Error('Не удалось прочитать JSON.')
            }
            await mutate({ kind: 'restore', backup })
            setFile(undefined)
            setStatus('История восстановлена.')
          }}
        />
      )}
      {status && <p role="status">{status}</p>}
    </section>
  )
}
export function ProfilePage() {
  const d = useDiary(),
    { logout } = useStore(),
    p = d.profile!
  const [edit, setEdit] = useState<{ record?: PersonalRecord }>(),
    [error, setError] = useState('')
  return (
    <>
      <div className="page-top">
        <h1>Профиль</h1>
        <Button variant="default" onClick={() => void logout().catch((e) => setError(e.message))}>
          Выйти
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <section className="panel">
        <div className="page-top">
          <div>
            <h2>{p.name}</h2>
            <small>@{d.username}</small>
          </div>
          <Link to="/profile/measurements">Изменить профиль</Link>
        </div>
        <dl className="summary">
          <div>
            <dt>Рост</dt>
            <dd>{p.height} см</dd>
          </div>
          <div>
            <dt>Дата рождения</dt>
            <dd>{formatDate(p.birth)}</dd>
          </div>
          <div>
            <dt>Часовой пояс</dt>
            <dd>{p.zone}</dd>
          </div>
          {p.startedOn && (
            <div>
              <dt>Начало тренировок</dt>
              <dd>{formatDate(p.startedOn)}</dd>
            </div>
          )}
        </dl>
      </section>
      <section>
        <div className="page-top">
          <h2>Личные рекорды</h2>
          <Button variant="default" onClick={() => setEdit({})}>
            Добавить рекорд
          </Button>
        </div>
        {!d.records.length && <p className="empty">Рекордов пока нет.</p>}
        <ul className="rows">
          {d.records.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.name}</strong> · {r.weight} кг{r.date && ' · ' + formatDate(r.date)}
              </div>
              <button className="text-action" onClick={() => setEdit({ record: r })}>
                Изменить
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Backup />
      {edit && <RecordEditor record={edit.record} close={() => setEdit(undefined)} />}
    </>
  )
}
