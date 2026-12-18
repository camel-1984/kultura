import { useEffect, useState } from 'react'
import { TextInput } from '@mantine/core'
import { DateRangeExport } from './DateRangeExport'
import { Dialog, Form } from './Forms'
import { api } from '../store'
import { downloadMarkdown } from '../download'

export function DiaryExport({ anchor, close }: { anchor: HTMLElement; close: () => void }) {
  const [access, setAccess] = useState<{ password?: string; from: string; to: string } | null>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void api<{ requiresPassword: true } | { from: string; to: string }>('diary-export/verify', {}).then((result) => {
      if (active) setAccess('requiresPassword' in result ? null : result)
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
      {access === null && <Form label="Открыть" submit={async (fields) => {
        const password = String(fields.get('password') ?? '')
        const bounds = await api<{ from: string; to: string }>('diary-export/verify', { password })
        setAccess({ password, ...bounds })
      }}>
        <TextInput name="password" type="password" label="Пароль" autoFocus autoComplete="current-password" maxLength={256} required />
      </Form>}
    </Dialog>
  )
}
