import { lazy, Suspense, useState } from 'react'
import { Button, Tabs } from '@mantine/core'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useDiary } from '../store'
import { PeriodEditor } from '../components/PeriodEditor'
import { formatDate } from '../dates'
import type { ProgramPeriod } from '../domain'
import { NotFoundPage } from './AccountPages'
const PlanText = lazy(() => import('../components/PlanText'))
export function ProgramsPage() {
  const d = useDiary()
  const [edit, setEdit] = useState<ProgramPeriod>()
  return (
    <>
      <h1>Тренировки</h1>
      <div className="catalog">
        {d.programs.map((p) => (
          <Link className="tile" to={'/programs/' + p.id} key={p.id}>
            {p.name}
          </Link>
        ))}
      </div>
      <section>
        <h2>История программ</h2>
        {!d.periods.length && <p className="empty">История программ пока пуста.</p>}
        <ul className="rows">
          {d.periods.map((p) => (
            <li key={p.id}>
              <div>
                <h3>
                  <Link to={'/programs/' + p.programId}>
                    {d.programs.find((i) => i.id === p.programId)?.name}
                  </Link>
                </h3>
                <Link to={'/?date=' + p.start}>
                  {formatDate(p.start)} · {p.end ? formatDate(p.end) : 'по настоящее время'}
                </Link>
                <p>
                  {p.days} дн. в неделю · {p.minutes} мин
                </p>
              </div>
              <button className="text-action" onClick={() => setEdit(p)}>
                Изменить
              </button>
            </li>
          ))}
        </ul>
      </section>
      {edit && (
        <PeriodEditor kind="period" choice={edit.programId} entry={edit} close={() => setEdit(undefined)} />
      )}
    </>
  )
}
export function ProgramPage() {
  const { id } = useParams(),
    d = useDiary()
  const [params, setParams] = useSearchParams()
  const [choose, setChoose] = useState(false)
  const p = d.programs.find((p) => p.id === id)
  if (!p) return <NotFoundPage />
  const days = d.days.filter((day) => day.programId === id)
  const versions = d.versions.filter((v) => v.programId === id)
  const ref = params.get('version'),
    slot = params.get('day') ?? days[0].id
  const v = ref ? versions.find((v) => v.id === ref) : versions[0]
  if (ref && ref !== 'template' && !v) return <NotFoundPage />
  const name = days.find((d) => d.id === slot)?.name ?? 'Общий текст'
  const text =
    slot === 'overview' ? (v?.overview ?? '') : (v?.days[slot] ?? days.find((d) => d.id === slot)?.plan ?? '')
  function select(key: string | null, value: string | null) {
    const next = new URLSearchParams(params)
    if (key) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next)
  }
  return (
    <>
      <Link className="back" to="/programs">
        ← Тренировки
      </Link>
      <div className="page-top">
        <h1>{p.name}</h1>
        {ref ? (
          <Button variant="default" onClick={() => select('version', null)}>
            Текущий план
          </Button>
        ) : (
          <Button onClick={() => setChoose(true)}>Выбрать программу</Button>
        )}
      </div>
      {ref && <p className="muted">{v ? 'Версия от ' + formatDate(v.date) : 'Исходный шаблон'}</p>}
      <section className="panel">
        <Tabs value={slot} onChange={(value) => select('day', value)}>
          <Tabs.List aria-label="Дни программы">
            {days.map((day) => (
              <Tabs.Tab key={day.id} value={day.id}>
                {day.name}
              </Tabs.Tab>
            ))}
            <Tabs.Tab value="overview">Общий текст</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel className="program-panel" value={slot}>
            <Suspense fallback={<p>Загрузка…</p>}>
              <PlanText
                key={p.id + slot + (ref ?? 'current')}
                program={p.id}
                slot={slot}
                name={name}
                text={text}
                readOnly={Boolean(ref)}
              />
            </Suspense>
          </Tabs.Panel>
        </Tabs>
      </section>
      {versions.length > 0 && (
        <details className="panel">
          <summary>История версий · {versions.length}</summary>
          <ul className="rows">
            {versions.map((v, i) => (
              <li key={v.id}>
                <button className="text-action" onClick={() => select('version', v.id)}>
                  Версия {versions.length - i}
                </button>
                <span>
                  {new Intl.DateTimeFormat('ru-RU', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: d.profile!.zone,
                  }).format(new Date(v.createdAt))}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {choose && <PeriodEditor kind="period" choice={p.id} close={() => setChoose(false)} />}
    </>
  )
}
