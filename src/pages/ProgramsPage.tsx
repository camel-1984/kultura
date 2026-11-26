import { lazy, Suspense, useRef, useState } from 'react'
import { Button, Textarea } from '@mantine/core'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useDiary, useMutation } from '../store'
import { Dialog } from '../components/Forms'
import { ArchivePanel } from '../components/ArchivePanel'
import { PeriodEditor } from '../components/PeriodEditor'
import { formatDate, includesDate } from '../dates'
import type { ProgramPeriod } from '../domain'
import { NotFoundPage } from './AccountPages'
const PlanText = lazy(() => import('../components/PlanText'))
export function ProgramsPage() {
  const d = useDiary()
  const [edit, setEdit] = useState<{ period: ProgramPeriod; anchor: HTMLElement }>()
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
        <h2 className="history-title">История программ</h2>
        {!d.periods.length && <p className="empty">История программ пока пуста.</p>}
        <ul className="rows">
          {d.periods.map((p) => (
            <li key={p.id}>
              <div>
                <h3>
                  {d.programs.find((i) => i.id === p.programId)?.name}
                </h3>
                <span className="muted">
                  {formatDate(p.start)} · {p.end ? formatDate(p.end) : 'по настоящее время'}
                </span>
                <p>
                  {p.days} дн. в неделю · {p.minutes} мин
                </p>
              </div>
              <button className="text-action" onClick={(e) => setEdit({ period: p, anchor: e.currentTarget })}>
                Изменить
              </button>
            </li>
          ))}
        </ul>
      </section>
      {edit && (
        <PeriodEditor kind="period" choice={edit.period.programId} entry={edit.period} anchor={edit.anchor} close={() => setEdit(undefined)} />
      )}
    </>
  )
}
function ProgramExport({ name, fileName, text, anchor, close }: {
  name: string; fileName: string; text: string; anchor: HTMLElement; close: () => void
}) {
  const [status, setStatus] = useState('')
  const textArea = useRef<HTMLTextAreaElement>(null)
  return (
    <Dialog title={name + ' · Markdown'} anchor={anchor} close={close}>
      <div className="form-body">
        <Textarea ref={textArea} label="Текст программы" readOnly value={text} autosize minRows={6} maxRows={14} />
        <div className="actions">
          <Button variant="default" onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              setStatus('Скопировано')
            } catch {
              textArea.current?.focus()
              textArea.current?.select()
              setStatus('Текст выделен. Нажмите ⌘C.')
            }
          }}>Скопировать</Button>
          <Button onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
            const link = document.createElement('a')
            link.href = url
            link.download = fileName + '.md'
            link.click()
            window.setTimeout(() => URL.revokeObjectURL(url), 1000)
          }}>Скачать .md</Button>
        </div>
        {status && <p role="status">{status}</p>}
      </div>
    </Dialog>
  )
}

export function ProgramPage() {
  const { id } = useParams()
  const d = useDiary()
  const mutate = useMutation(true)
  const [params, setParams] = useSearchParams()
  const [choose, setChoose] = useState<HTMLElement>()
  const [exportFrom, setExportFrom] = useState<HTMLElement>()
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const p = d.programs.find((p) => p.id === id)
  if (!p) return <NotFoundPage />
  const days = d.days.filter((day) => day.programId === p.id)
  const versions = d.versions.filter((v) => v.programId === p.id)
  const current = versions[0]
  const ref = params.get('version')
  const targetDay = params.get('day')
  const selected = ref ? versions.find((v) => v.id === ref) : current
  const archived = Boolean(ref && selected)
  const active = d.periods.some((period) => period.programId === p.id && includesDate(period, d.today))
  const text = (day: typeof days[number]) => selected?.days[day.id] ?? day.plan
  function selectVersion(value: string | null) {
    const next = new URLSearchParams(params)
    if (value) next.set('version', value)
    else next.delete('version')
    setParams(next)
  }
  async function changeVersion(versionId: string, action: 'restore' | 'delete') {
    if (pending) return
    setError('')
    setPending(versionId)
    try {
      await mutate(action === 'restore'
        ? { kind: 'version-restore', programId: p!.id, versionId, id: crypto.randomUUID() }
        : { kind: 'version-delete', programId: p!.id, versionId })
      if (action === 'restore' || ref === versionId) selectVersion(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending('')
    }
  }
  return (
    <>
      <Link className="back" to="/programs">
        ← Тренировки
      </Link>
      <div className="page-top">
        <h1>{p.name}</h1>
        <div className="actions">
          <Button variant="default" onClick={(e) => setExportFrom(e.currentTarget)}>Полная программа</Button>
          {archived ? (
            <>
              <Button variant="default" onClick={() => selectVersion(null)}>Текущая программа</Button>
              {ref !== current?.id && (
                <Button loading={pending === ref} disabled={Boolean(pending)}
                  onClick={() => void changeVersion(ref!, 'restore')}>Восстановить версию</Button>
              )}
            </>
          ) : (
            <Button disabled={active} onClick={(e) => setChoose(e.currentTarget)}>Утвердить программу</Button>
          )}
        </div>
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
      <p className="muted">
        {archived && selected ? 'Версия от ' + formatDate(selected.date)
          : active ? 'Действует сейчас' : selected ? 'Программа пока не действует' : 'Шаблон программы'}
      </p>
      <Suspense fallback={<p role="status">Загрузка…</p>}>
        <section className={days.length === 4 ? 'program-grid program-grid-pairs' : 'program-grid'}
          aria-label="Дни программы">
          {days.map((day) => (
            <PlanText key={day.id + ':' + (ref ?? 'current')} program={p.id} slot={day.id}
              name={day.name} text={text(day)} readOnly={archived} scrollTo={targetDay === day.id} />
          ))}
        </section>
      </Suspense>
      {versions.length > 0 && (
        <ArchivePanel title="История версий" count={versions.length}>
          <ul className="rows">
            {versions.map((version, i) => (
              <li key={version.id}>
                <div>
                  <button className="text-action archive-item-name" onClick={() => selectVersion(i === 0 ? null : version.id)}>
                    Версия {versions.length - i}
                  </button>
                  {i === 0 && <span className="muted"> · текущая</span>}
                  <p className="muted">
                    {new Intl.DateTimeFormat('ru-RU', {
                      dateStyle: 'medium', timeStyle: 'short', timeZone: d.profile!.zone,
                    }).format(new Date(version.createdAt))}
                  </p>
                </div>
                <Button className="delete-button" size="compact-sm" aria-label={'Удалить версию ' + (versions.length - i)}
                  disabled={Boolean(pending)} loading={pending === version.id}
                  onClick={() => void changeVersion(version.id, 'delete')}>Удалить</Button>
              </li>
            ))}
          </ul>
        </ArchivePanel>
      )}
      {choose && <PeriodEditor kind="period" choice={p.id} anchor={choose} close={() => setChoose(undefined)} />}
      {exportFrom && <ProgramExport name={p.name} fileName={p.id}
        text={['**gym**', ...days.map((day) => text(day).trim()).filter(Boolean)].join('\n\n') + '\n'}
        anchor={exportFrom} close={() => setExportFrom(undefined)} />}
    </>
  )
}
