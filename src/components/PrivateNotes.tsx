import { EditButton } from './EditButton'
import { useEffect, useState } from 'react'
import { Button, Textarea, TextInput } from '@mantine/core'
import { formatNoteDate } from '../dates'
import { downloadMarkdown } from '../download'
import { PRIVATE_NOTE_MAX_LENGTH, type PrivateNote } from '../domain'
import { api } from '../store'
import { DayField, Dialog, Form, str, InvalidFields, useIdForEntry } from './Forms'

type Response = { entries: PrivateNote[] | null }

export function PrivateNotes({ today, zone, registered }: { today: string; zone: string; registered?: string | null }) {
  const [entries, setEntries] = useState<Response['entries']>()
  const [access, setAccess] = useState<{ configured: boolean; hasLegacy: boolean }>()
  const [prompt, setPrompt] = useState<HTMLElement>()
  const [exportAnchor, setExportAnchor] = useState<HTMLElement>()
  const [editor, setEditor] = useState<{ anchor: HTMLElement; entry?: PrivateNote }>()
  const [error, setError] = useState('')
  const [locking, setLocking] = useState(false)

  useEffect(() => {
    let active = true
    void api<Response & { configured: boolean; hasLegacy: boolean }>('private-notes').then(({ entries, configured, hasLegacy }) => {
      if (active) {
        setEntries(entries?.filter(({ date }) => !registered || date >= registered) ?? null)
        setAccess({ configured, hasLegacy })
      }
    }, (error: Error) => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [registered])

  async function lock() {
    setLocking(true)
    setError('')
    try {
      await api('private-notes/lock', {})
      setEntries(null)
      setExportAnchor(undefined)
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setLocking(false)
    }
  }

  return (
    <section className="panel private-notes" aria-labelledby="private-notes-heading">
      <div className="section-head">
        <h2 id="private-notes-heading">Записи</h2>
        <div className="actions">
          {entries ? (
            <>
              <Button variant="default" disabled={locking || entries.length === 0}
                onClick={(event) => setExportAnchor(event.currentTarget)}>Выгрузить записи</Button>
              <Button variant="default" onClick={(event) => setEditor({ anchor: event.currentTarget })}>
                Добавить запись
              </Button>
              <Button variant="default" aria-disabled={locking || undefined} onClick={() => { if (!locking) void lock() }}>Закрыть</Button>
            </>
          ) : (
            <Button variant="default" disabled={!access} onClick={(event) => setPrompt(event.currentTarget)}>Открыть</Button>
          )}
        </div>
      </div>
      {error && <p className="error-line" role="alert">{error}</p>}
      {entries && (entries.length ? (
        <ol className="private-notes-list" role="list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div className="section-head">
                <time dateTime={entry.date}>{formatNoteDate(entry.date, entry.createdAt, zone)}</time>
                <EditButton
                  onClick={(event) => setEditor({ anchor: event.currentTarget, entry })} />
              </div>
              <p className="private-note-text">{entry.note}</p>
            </li>
          ))}
        </ol>
      ) : <p className="empty">Нет записей.</p>)}
      {prompt && access && (
        <Dialog title={access.configured ? 'Записи' : 'Задать пароль для записей'} anchor={prompt} close={() => setPrompt(undefined)}>
          <Form label={access.configured ? 'Открыть' : 'Задать пароль'} submit={async (fields) => {
            const password = fields.get('password')
            if (!access.configured && password !== fields.get('confirmation')) throw new InvalidFields(['confirmation'])
            const next = access.configured
              ? await api<Response>('private-notes/unlock', { password })
              : await api<Response>('private-notes/setup', { password, previousPassword: fields.get('previousPassword') ?? undefined })
            setEntries(next.entries?.filter(({ date }) => !registered || date >= registered) ?? null)
            setAccess({ configured: true, hasLegacy: false })
            setError('')
            setPrompt(undefined)
          }}>
            {access.hasLegacy && (
              <TextInput type="password" name="previousPassword" label="Пароль аккаунта" autoFocus
                autoComplete="current-password" maxLength={256} required />
            )}
            <TextInput type="password" name="password" autoFocus={!access.hasLegacy} label={access.configured ? 'Пароль' : 'Новый пароль'}
              autoComplete={access.configured ? 'current-password' : 'new-password'}
              minLength={access.configured ? undefined : 4} maxLength={256} required />
            {!access.configured && (
              <TextInput type="password" name="confirmation" label="Повторите пароль"
                autoComplete="new-password" maxLength={256} required />
            )}
          </Form>
        </Dialog>
      )}
      {exportAnchor && entries && entries.length > 0 && (
        <PrivateNotesExport entries={entries} fromDefault={registered ?? today} today={today} zone={zone} anchor={exportAnchor} close={() => setExportAnchor(undefined)} />
      )}
      {editor && (
        <PrivateNoteEditor entry={editor.entry} today={today} registered={registered ?? today} anchor={editor.anchor}
          close={() => setEditor(undefined)} update={(next) => setEntries(next?.filter(({ date }) => !registered || date >= registered) ?? null)} />
      )}
    </section>
  )
}

function PrivateNotesExport({ entries, fromDefault, today, zone, anchor, close }: {
  entries: PrivateNote[]
  fromDefault: string
  today: string
  zone: string
  anchor: HTMLElement
  close: () => void
}) {
  const [fromDate, setFromDate] = useState(fromDefault)
  return (
    <Dialog title="Выгрузить записи" anchor={anchor} close={close}>
      <Form label="Скачать .md" submit={async (fields) => {
        const from = str(fields, 'from'), to = str(fields, 'to')
        if (to < from) throw new InvalidFields(['to'])
        const sections = entries.filter(({ date }) => date >= from && date <= to)
          .map(({ date, note, createdAt }) => `## ${formatNoteDate(date, createdAt, zone)}\n\n${note}`)
        if (!sections.length) throw new Error('За этот период записей нет.')
        downloadMarkdown('Записи.md', ['# Записи', ...sections].join('\n\n') + '\n')
        close()
      }}>
        <div className="fields pair">
          <DayField name="from" label="Начало" value={fromDefault} min={fromDefault} max={today} onDateChange={setFromDate} required />
          <DayField name="to" label="Конец" value={today} min={fromDate} max={today} required />
        </div>
      </Form>
    </Dialog>
  )
}

function PrivateNoteEditor({ entry, anchor, close, today, registered, update }: {
  entry?: PrivateNote
  anchor: HTMLElement
  close: () => void
  today: string
  registered: string
  update: (entries: Response['entries']) => void
}) {
  const id = useIdForEntry(entry?.id)
  async function save(action: 'save' | 'remove', body: object) {
    const next = await api<Response>('private-notes/' + action, body)
    update(next.entries)
    close()
  }

  return (
    <Dialog title={entry ? 'Запись дневника' : 'Добавить запись'} anchor={anchor} close={close}>
      <Form submit={(fields) => save('save', { id, date: str(fields, 'date'), note: str(fields, 'note') })}
        remove={entry && (() => save('remove', { id }))}>
        <DayField value={entry?.date ?? today} min={registered} max={today} required />
        <Textarea name="note" label="Запись" defaultValue={entry?.note} maxLength={PRIVATE_NOTE_MAX_LENGTH}
          autosize minRows={7} maxRows={18} required />
      </Form>
    </Dialog>
  )
}
