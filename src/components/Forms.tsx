import { useRef, useState, type ReactNode } from 'react'
import { Alert, Button, Modal, TextInput } from '@mantine/core'
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
export const optional = (f: FormData, k: string) => str(f, k) || null
export const num = (f: FormData, k: string) => Number(f.get(k))
export const maybeNum = (f: FormData, k: string) => (str(f, k) ? num(f, k) : null)
export const useIdForEntry = (id?: string) => {
  const [key] = useState(() => id ?? crypto.randomUUID())
  return key
}
export function Form({
  children,
  submit,
  label = 'Сохранить',
  extra,
}: {
  children: ReactNode
  submit: (data: FormData) => Promise<void>
  label?: string
  extra?: ReactNode
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault()
        if (lock.current) return
        const data = new FormData(event.currentTarget)
        lock.current = true
        setBusy(true)
        setError('')
        try {
          await submit(data)
        } catch (e) {
          setError((e as Error).message)
        } finally {
          lock.current = false
          setBusy(false)
        }
      }}
    >
      <fieldset className="form-body" disabled={busy}>
        {children}
      </fieldset>
      {error && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      <div className="actions form-actions">
        <Button type="submit" loading={busy}>
          {label}
        </Button>
        {extra}
      </div>
    </form>
  )
}
export function Field({
  name,
  label,
  value,
  min = 0.1,
  max = 1000,
  step = 0.1,
  required = false,
  placeholder,
}: {
  name: string
  label: string
  value?: number | null
  min?: number
  max?: number
  step?: number
  required?: boolean
  placeholder?: string
}) {
  return (
    <TextInput
      type="number"
      inputMode={step === 1 ? 'numeric' : 'decimal'}
      {...{ name, label, min, max, step, required, placeholder }}
      defaultValue={value ?? ''}
    />
  )
}
export function DayField({
  name = 'date',
  label = 'Дата',
  value,
  required = false,
  max,
}: {
  name?: string
  label?: string
  value?: string | null
  required?: boolean
  max?: string
}) {
  return <TextInput type="date" {...{ name, label, required, max }} defaultValue={value ?? ''} />
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  return (
    <Modal opened onClose={close} title={title} closeButtonProps={{ 'aria-label': 'Закрыть' }}>
      {children}
    </Modal>
  )
}
export function Confirm({
  title,
  action,
  label = 'Удалить',
  close,
}: {
  title: string
  action: () => Promise<void>
  label?: string
  close: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog title={title} close={close}>
      <div className="actions">
        <Button data-autofocus variant="default" onClick={close}>
          Отмена
        </Button>
        <Button
          color="red"
          loading={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await action()
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          {label}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
