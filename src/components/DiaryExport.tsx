import { useEffect, useState } from 'react'
import { NotePasswordFields, type NoteAccess } from './NotePasswordFields'
import { DateRangeExport } from './DateRangeExport'
import { Dialog, Form, InvalidFields } from './Forms'
import { api } from '../store'
import { downloadMarkdown } from '../download'

export function DiaryExport({ anchor, close }: { anchor: HTMLElement; close: () => void }) {
  const [access, setAccess] = useState<{ password?: string; from: string; to: string } | null>()
  const [credentials, setCredentials] = useState({ configured: true, hasLegacy: false })
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void api<(NoteAccess & { requiresPassword: true }) | { from: string; to: string }>('diary-export/verify', {}).then((result) => {
      if (!active) return
      if ('requiresPassword' in result) {
        setCredentials(result)
        setAccess(null)
      } else setAccess(result)
    }, (error: Error) => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [])
  if (access === undefined && !error) return null
  if (access) return (
    <DateRangeExport title="Выгрузить всё" anchor={anchor} close={close} fromDefault={access.from} today={access.to}
      download={async (from, to) => {
        try {
          const { markdown } = await api<{ markdown: string }>('diary-export', { password: access.password, from, to })
          downloadMarkdown('Культура.md', markdown)
        } catch (error) {
          if (!access.password && (error as { status?: number }).status === 403) setAccess(null)
          throw error
        }
      }} />
  )
  return (
    <Dialog title="Выгрузить всё" anchor={anchor} close={close}>
      {error && <p className="error-line" role="alert">{error}</p>}
      {access === null && <Form label={credentials.configured ? 'Открыть' : 'Задать пароль'} submit={async (fields) => {
        const password = String(fields.get('password') ?? '')
        if (!credentials.configured) {
          if (password !== fields.get('confirmation')) throw new InvalidFields(['confirmation'])
          await api('private-notes/setup', { password, previousPassword: fields.get('previousPassword') ?? undefined, exportOnly: true })
          setCredentials({ configured: true, hasLegacy: false })
        }
        const bounds = await api<{ from: string; to: string }>('diary-export/verify', { password })
        setAccess({ password, ...bounds })
      }}>
        {!credentials.configured && <p>Для выгрузки задайте пароль раздела «Записи».</p>}
        <NotePasswordFields {...credentials} />
      </Form>}
    </Dialog>
  )
}
