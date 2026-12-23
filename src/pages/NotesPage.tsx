import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatNoteDate } from '../dates'
import { PrivateNotes } from '../components/PrivateNotes'
import { isDesktop, useDiary, useMutation } from '../store'

export function NotesPage() {
  const { notes = [], today, profile } = useDiary()
  const zone = profile!.zone
  const mutate = useMutation(true)
  const [markError, setMarkError] = useState(false)
  const [pendingMark, setPendingMark] = useState<{ id: string; marked: boolean }>()

  return (
    <>
      <Link className="back" to="/profile">← Профиль</Link>
      <h1>Заметки</h1>
      {notes.length === 0 ? (
        <p className="empty">Пока нет заметок.</p>
      ) : (
        <ol className="notes-feed" role="list">
          {notes.map(({ id, date, note, createdAt, marked }) => {
            const pressed = pendingMark?.id === id ? pendingMark.marked : marked
            return (
              <li key={id} className="panel note-card" data-marked={pressed || undefined}>
                <Link className="note-date" to={(id.startsWith('recovery:') ? '/recovery' : '/') + '?date=' + date}>
                  <time dateTime={date}>{formatNoteDate(date, createdAt, zone)}</time>
                </Link>
                <button type="button" className="note-card-text" aria-pressed={pressed} title={note}
                  disabled={Boolean(pendingMark)}
                  onClick={async () => {
                    setMarkError(false)
                    setPendingMark({ id, marked: !marked })
                    try {
                      await mutate({ kind: 'note-mark', id, marked: !marked })
                    } catch {
                      setMarkError(true)
                    } finally {
                      setPendingMark(undefined)
                    }
                  }}>
                  <span>{note}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {markError && <p className="error-line" role="alert">Не удалось сохранить отметку.</p>}
      {isDesktop && <PrivateNotes today={today} zone={zone} registered={profile?.diaryStartedOn} />}
    </>
  )
}
