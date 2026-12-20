import { EditButton } from '../components/EditButton'
import { downloadMarkdown } from '../download'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button, Textarea, TextInput } from '@mantine/core'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { isDesktop, useDiary, useMutation, useStore } from '../store'
import { Dialog, Form, str, useIdForEntry } from '../components/Forms'
import { TrainingActivity } from '../components/TrainingActivity'
import { ArchivePanel } from '../components/ArchivePanel'
import { PeriodEditor } from '../components/PeriodEditor'
import { formatDate, formatTimestamp, includesDate } from '../dates'
import type { Program, ProgramPeriod, Version } from '../domain'
import { NotFoundPage } from './AccountPages'
import { planTextScreen, preloadTrainingScreens, statisticsScreen } from '../trainingScreens'
const PlanText = planTextScreen.Component

function ProgramEditor({ program, anchor, close }: {
  program?: Program
  anchor: HTMLElement
  close: () => void
}) {
  const { days } = useDiary()
  const mutate = useMutation()
  const navigate = useNavigate()
  const id = useIdForEntry(program?.id)
  const [blocks, setBlocks] = useState(() => program
    ? days.filter((day) => day.programId === id && !day.hidden).map(({ id, name }) => ({ id, name }))
    : [{ id: crypto.randomUUID(), name: '' }])
  return (
    <Dialog title={program ? 'Настройка программы' : 'Новая программа'} anchor={anchor} close={close}>
      <Form submit={async (fields) => {
        await mutate({ kind: 'program-save', id, name: str(fields, 'name'),
          days: blocks.map((day) => ({ id: day.id, name: str(fields, day.id) })) })
        close()
        if (!program) navigate('/programs/' + id)
      }} remove={program && (async () => {
        await mutate({ kind: 'program-hide', id })
        close()
      })}>
        <TextInput name="name" label="Название программы" defaultValue={program?.name} data-autofocus maxLength={100} required />
        <fieldset className="program-blocks">
          <legend>Дни программы</legend>
          {blocks.map((day, index) => (
            <div className="program-block" key={day.id}>
              <TextInput name={day.id} aria-label={'День ' + (index + 1)} defaultValue={day.name} maxLength={100} required />
              <Button variant="subtle" aria-label={'Убрать день ' + (index + 1)}
                disabled={blocks.length === 1} onClick={() => setBlocks((items) => items.filter(({ id }) => id !== day.id))}>×</Button>
            </div>
          ))}
          <Button variant="default" disabled={blocks.length >= 20}
            onClick={() => setBlocks((items) => [...items, { id: crypto.randomUUID(), name: '' }])}>Добавить день</Button>
        </fieldset>
      </Form>
    </Dialog>
  )
}

export function ProgramsPage() {
  const d = useDiary()
  const { ready, trainingStatistics, preparePage } = useStore()
  const [edit, setEdit] = useState<{ period: ProgramPeriod; anchor: HTMLElement }>()
  const [catalog, setCatalog] = useState<{ program?: Program; anchor: HTMLElement }>()
  const visible = d.programs.filter(({ hidden }) => !hidden)
  useEffect(() => {
    if (!isDesktop || !ready) return
    const handle = window.requestIdleCallback(() => {
      preloadTrainingScreens()
      void trainingStatistics.load(d.revision).catch(() => {})
    }, { timeout: 1000 })
    return () => window.cancelIdleCallback(handle)
  }, [d.revision, d.today, ready, trainingStatistics])
  function prepareProgram(id: string) {
    planTextScreen.preload()
    preparePage(`/programs/${id}`)
  }
  function prepareStatistics() {
    statisticsScreen.preload()
    void trainingStatistics.load(d.revision).catch(() => {})
  }
  return (
    <>
      <div className="page-top">
        <h1>Тренировки</h1>
        <div className="actions">
          {isDesktop && <Button component={Link} to="/programs/statistics" className="training-statistics-link" variant="default"
            onPointerEnter={prepareStatistics} onFocus={prepareStatistics}>Статистика</Button>}
          <Button variant="default" onClick={(e) => setCatalog({ anchor: e.currentTarget })}>Новая программа</Button>
        </div>
      </div>
      <div className="catalog program-catalog">
        {visible.map((p) => (
          <article className="program-tile" key={p.id}>
            <Link className="tile" to={'/programs/' + p.id} onPointerEnter={() => prepareProgram(p.id)}
              onFocus={isDesktop ? () => prepareProgram(p.id) : undefined}>{p.name}</Link>
            <EditButton className="program-tile-edit" label={'Настроить: ' + p.name}
              onClick={(e) => setCatalog({ program: p, anchor: e.currentTarget })} />
          </article>
        ))}
      </div>
      {catalog && <ProgramEditor {...catalog} close={() => setCatalog(undefined)} />}
      <TrainingActivity />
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
                  {p.days} дн./нед. · {p.minutes} мин.
                </p>
              </div>
              <EditButton onClick={(e) => setEdit({ period: p, anchor: e.currentTarget })} />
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
  return (
    <Dialog title={name} anchor={anchor} close={close}>
      <div className="form-body">
        <Textarea label="Текст программы" readOnly value={text} autosize minRows={6} maxRows={14}
          classNames={{ input: 'program-export-input' }} />
        <div className="actions">
          <Button variant="default" onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              setStatus('')
            } catch {
              setStatus('Не удалось скопировать.')
            }
          }}>Скопировать</Button>
          <Button onClick={() => downloadMarkdown(fileName + '.md', text)}>Скачать .md</Button>
        </div>
        {status && <p className="error-line" role="alert">{status}</p>}
      </div>
    </Dialog>
  )
}

function ProgramNotes({ version, label, anchor, close, save }: {
  version: Version; label: string; anchor: HTMLElement; close: () => void; save: (notes: string) => Promise<void>
}) {
  const [text, setText] = useState(version.notes)
  const [editing, setEditing] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const input = field.current
    if (!input) return
    const end = input.value.length
    input.focus({ preventScroll: true })
    input.setSelectionRange(end, end)
    input.scrollTop = input.scrollHeight
  }, [editing])
  return (
    <Dialog title={<span className="program-note-title">Замечания · {label}</span>} anchor={anchor} close={close}>
      {editing ? (
        <Form submit={async (fields) => {
          const value = str(fields, 'notes')
          if (value !== text) await save(value)
          setText(value)
          setEditing(false)
        }}>
          <Textarea ref={field} name="notes" aria-label="Замечания по программе" defaultValue={text}
            autosize minRows={6} maxRows={14} maxLength={64000} />
        </Form>
      ) : (
        <div className="form-body">
          {text ? <p className="program-note-text">{text}</p> : <p className="empty">Замечаний пока нет.</p>}
          <div className="actions form-actions">
            <Button variant="default" onClick={() => setEditing(true)}>Изменить</Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function ProgramPage() {
  const { id } = useParams()
  const d = useDiary()
  const { ready, error: loadError, programDrafts, updateProgramDraft } = useStore()
  const mutate = useMutation(true)
  const [params, setParams] = useSearchParams()
  const ref = params.get('version')
  const lastVersion = useRef(ref)
  useLayoutEffect(() => {
    if (ready) lastVersion.current = ref
  }, [ready, ref])
  const [choose, setChoose] = useState<HTMLElement>()
  const [exportFrom, setExportFrom] = useState<HTMLElement>()
  const [notes, setNotes] = useState<{ anchor: HTMLElement; version: Version }>()
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const p = d.programs.find((p) => p.id === id)
  if (!p || p.hidden) return <NotFoundPage />
  const programDays = d.days.filter((day) => day.programId === p.id)
  const versions = d.versions.filter((v) => v.programId === p.id)
  const versionLabel = (version: Version) => 'Версия от ' + formatTimestamp(version.activatedAt, d.profile!.zone)
  const current = versions[0]
  const shownVersion = ready ? ref : lastVersion.current
  const targetDay = params.get('day')
  const selected = shownVersion ? versions.find((v) => v.id === shownVersion) : current
  const archived = Boolean(shownVersion && selected)
  const days = programDays.filter((day) => archived ? Object.hasOwn(selected?.days ?? {}, day.id) : !day.hidden)
  const active = d.periods.some((period) => period.programId === p.id && includesDate(period, d.today))
  const savedText = (day: typeof days[number]) => selected?.days[day.id] ?? day.plan
  const draft = programDrafts[p.id] ?? {}
  const edits = Object.fromEntries(days.flatMap((day) => {
    const value = draft[day.id]
    return value !== undefined && value.trim() !== savedText(day).trim() ? [[day.id, value] as const] : []
  }))
  const hasEdits = !archived && Object.keys(edits).length > 0
  const text = (day: typeof days[number]) => (!archived ? draft[day.id] : undefined) ?? savedText(day)
  const clearApprovedDraft = () => updateProgramDraft(p.id, (pendingDays) =>
    Object.fromEntries(Object.entries(pendingDays).filter(([day, value]) => draft[day] !== value)))
  function saveDayDraft(day: typeof days[number], value: string) {
    const unchanged = value.trim() === savedText(day).trim()
    updateProgramDraft(day.programId, (pendingDays) => {
      const next = { ...pendingDays }
      if (unchanged) delete next[day.id]
      else next[day.id] = value
      return next
    })
  }

  async function approveProgram(anchor: HTMLElement) {
    if (pending || !ready) return
    if (!active) {
      setChoose(anchor)
      return
    }
    if (!hasEdits) return
    setError('')
    setPending('approve')
    try {
      await mutate({ kind: 'plan-approve', programId: p!.id, edits })
      clearApprovedDraft()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending('')
    }
  }
  function selectVersion(value: string | null) {
    const next = new URLSearchParams(params)
    if (value) next.set('version', value)
    else next.delete('version')
    setParams(next)
  }
  function resetDraft() {
    setError('')
    updateProgramDraft(p!.id, () => ({}))
  }
  async function deleteVersion(versionId: string) {
    if (pending || !ready) return
    setError('')
    setPending(versionId)
    try {
      await mutate({ kind: 'version-delete', programId: p!.id, versionId })
      if (ref === versionId) selectVersion(null)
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
        <div className="actions program-actions">
          {!archived && !hasEdits && (
            <Button variant="default" disabled={!ready}
              onClick={(e) => setExportFrom(e.currentTarget)}>Полная программа</Button>
          )}
          {!archived && Object.keys(draft).length > 0 && (
            <Button type="button" variant="default" disabled={!ready || Boolean(pending)} onClick={resetDraft}>Сбросить черновик</Button>
          )}
          <Button variant="default" disabled={!ready || !selected || Boolean(pending)}
            onClick={(e) => {
              if (selected) setNotes({ anchor: e.currentTarget, version: selected })
            }}>Замечания</Button>
          {archived ? (
            <Button variant="default" disabled={!ready || Boolean(pending)}
              onClick={() => selectVersion(null)}>Текущая программа</Button>
          ) : (
            <Button aria-disabled={Boolean(pending) || undefined} disabled={!ready || (active && !hasEdits)}
              onClick={(e) => void approveProgram(e.currentTarget)}>Утвердить программу</Button>
          )}
        </div>
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
      <p className="muted">
        {hasEdits ? 'Черновик'
          : archived && selected ? versionLabel(selected)
          : active ? 'Текущая программа' : selected ? 'Программа неактивна' : 'Шаблон программы'}
      </p>
      <section className={days.length === 4 ? 'program-grid program-grid-pairs' : 'program-grid'}
        aria-label="Дни программы" aria-busy={(!ready && !loadError) || pending === 'approve'}
        inert={!ready || pending === 'approve'}>
        {days.map((day) => (
          <PlanText key={day.id + ':' + (shownVersion ?? 'current')} slot={day.id}
            name={day.name} text={text(day)} readOnly={archived} scrollTo={ready && targetDay === day.id}
            applyDraft={(value) => saveDayDraft(day, value)} />
        ))}
      </section>
      {versions.length > 0 && (
        <ArchivePanel title="История версий" count={versions.length}>
          <ul className="rows">
            {versions.map((version, i) => (
              <li key={version.id}>
                <button type="button" className="text-action archive-item-name" aria-disabled={!ready || Boolean(pending)}
                  aria-current={version.id === selected?.id ? 'true' : undefined}
                  onClick={() => {
                    if (ready && !pending) selectVersion(i === 0 ? null : version.id)
                  }}>
                  {versionLabel(version)}
                </button>
                <Button size="compact-sm" aria-label={'Удалить: ' + versionLabel(version)}
                  disabled={!ready} aria-disabled={Boolean(pending) || undefined}
                  onClick={() => void deleteVersion(version.id)}>Удалить</Button>
              </li>
            ))}
          </ul>
        </ArchivePanel>
      )}
      {choose && <PeriodEditor kind="period" choice={p.id} anchor={choose} close={() => setChoose(undefined)}
        draft={hasEdits ? { edits, clear: clearApprovedDraft } : undefined} />}
      {notes && (
        <ProgramNotes version={notes.version}
          label={'Версия от ' + new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: d.profile!.zone })
            .format(new Date(notes.version.activatedAt))}
          anchor={notes.anchor} close={() => setNotes(undefined)}
          save={(value) => mutate({ kind: 'version-notes', programId: p.id, versionId: notes.version.id, notes: value })} />
      )}
      {exportFrom && <ProgramExport name={p.name} fileName={p.id}
        text={['# ' + p.name, ...days.map((day) => ['## ' + day.name, text(day).trim()].filter(Boolean).join('\n\n'))]
          .join('\n\n') + '\n'}
        anchor={exportFrom} close={() => setExportFrom(undefined)} />}
    </>
  )
}
