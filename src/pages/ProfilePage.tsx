import { EditButton } from '../components/EditButton'
import { Picker } from '../components/Picker'
import { useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { Chronology } from '../components/Chronology'
import { Button } from '@mantine/core'
import { recordExercises, type PersonalRecord } from '../domain'
import { formatDate, formatNumber } from '../dates'
import { useDiary, useMutation, useStore } from '../store'
import { desktopAppearance } from '../appearance'
import { Dialog, Form, Field, DayField, str, num, optional, useIdForEntry } from '../components/Forms'
function RecordEditor({ record, anchor, close, appearanceToggle }: {
  record?: PersonalRecord
  anchor: HTMLElement
  close: () => void
  appearanceToggle?: RefObject<HTMLButtonElement | null>
}) {
  const { today, profile } = useDiary()
  const id = useIdForEntry(record?.id),
    mutate = useMutation()
  return (
    <Dialog title="Личный рекорд" anchor={anchor} close={close} overlayShortcut={appearanceToggle}>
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
        <Picker name="name" label="Упражнение" required
          defaultValue={recordExercises.some((exercise) => exercise === record?.name) ? record?.name : null}
          data={[...recordExercises]} />
        <div className="fields pair">
          <Field name="weight" label="Масса, кг" value={record?.weight} required />
          <Field name="reps" label="Повторения" value={record?.reps} min={1} max={1000} step={1} required />
        </div>
        <DayField label="Дата рекорда" value={record?.date} min={profile?.diaryStartedOn ?? undefined} max={today} />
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
  const appearanceToggle = useRef<HTMLButtonElement>(null)
  const weight = d.latestWeight
  const age =
    Number(d.today.slice(0, 4)) - Number(p.birth.slice(0, 4)) -
    Number(d.today.slice(5) < p.birth.slice(5))
  return (
    <>
      <div className="page-top">
        <h1>Профиль</h1>
        <div className="actions">
          <Button component={Link} to="/profile/notes" variant="default" className="profile-notes">
            Заметки
          </Button>
          <Button variant="default" onClick={() => void logout().catch((e) => setError(e.message))}>
            Выйти
          </Button>
        </div>
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
      <section className="panel">
        <h2>{desktopAppearance
          ? <button type="button" className="appearance-toggle" ref={appearanceToggle}
              aria-description="Переключить оформление" onClick={desktopAppearance.toggle}>{p.name}</button>
          : p.name}</h2>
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
        <div className="page-top">
          <h2 className="history-title">История рекордов</h2>
          <Button variant="default" onClick={(e) => setEdit({ anchor: e.currentTarget })}>
            Добавить рекорд
          </Button>
        </div>
        {!d.records.length && <p className="empty">Рекордов пока нет.</p>}
        <ul className="rows">
          {d.records.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.name}</strong> · {formatNumber(r.weight)} кг
                {r.reps !== null && <> <span className="record-times">×</span> {r.reps}</>}
                {r.date && ' · ' + formatDate(r.date)}
              </div>
              <EditButton onClick={(e) => setEdit({ record: r, anchor: e.currentTarget })} />
            </li>
          ))}
        </ul>
      </section>
      <Chronology />
      {edit && <RecordEditor record={edit.record} anchor={edit.anchor} close={() => setEdit(undefined)}
        appearanceToggle={desktopAppearance ? appearanceToggle : undefined} />}
    </>
  )
}
