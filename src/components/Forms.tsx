import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Modal, TextInput } from '@mantine/core'
import { formatInputDate, maskInputDate, parseInputDate } from '../dates'
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
export const optional = (f: FormData, k: string) => str(f, k) || null
export const num = (f: FormData, k: string) => Number(str(f, k).replace(',', '.'))
export const maybeNum = (f: FormData, k: string) => (str(f, k) ? num(f, k) : null)
export const useIdForEntry = (id?: string) => {
  const [key] = useState(() => id ?? crypto.randomUUID())
  return key
}
export function Form({
  children,
  submit,
  label = 'Сохранить',
  remove,
  saveDisabled = false,
}: {
  children: ReactNode
  submit: (data: FormData) => Promise<void>
  label?: string
  remove?: () => Promise<void>
  saveDisabled?: boolean
}) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'save' | 'remove'>()
  const busy = pending !== undefined
  const lock = useRef(false)
  async function run(action: 'save' | 'remove', perform: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setPending(action)
    setError('')
    try {
      await perform()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      lock.current = false
      setPending(undefined)
    }
  }
  return (
    <form
      onInvalid={(event) => {
        if (event.defaultPrevented) return
        event.preventDefault()
        const field = event.currentTarget.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')
        if (field === event.target) {
          setError('Заполните обязательные поля и проверьте значения.')
          field.focus()
        }
      }}
      onSubmit={(event) => {
        event.preventDefault()
        if (saveDisabled) return
        const data = new FormData(event.currentTarget)
        void run('save', () => submit(data))
      }}
    >
      <fieldset className="form-body" disabled={busy}>
        {children}
      </fieldset>
      {error && <p className="error-line" role="alert">{error}</p>}
      <div className="actions form-actions">
        <Button type="submit" loading={pending === 'save'} disabled={saveDisabled || pending === 'remove'}>
          {label}
        </Button>
        {remove && (
          <Button
            type="button"
            className="delete-button"
            loading={pending === 'remove'}
            disabled={pending === 'save'}
            onClick={() => void run('remove', remove)}
          >
            Удалить
          </Button>
        )}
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
  const [error, setError] = useState('')
  const integer = step === 1
  function validate(input: HTMLInputElement) {
    const text = input.value.trim()
    const number = Number(text.replace(',', '.'))
    const steps = (number - min) / step
    let issue = ''
    if (!text) {
      if (required) issue = 'Заполните поле.'
    } else if (!/^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text) || (integer && !Number.isInteger(number))) {
      issue = integer ? 'Введите целое число.' : 'Введите число.'
    } else if (number < min || number > max) {
      issue = 'Допустимое значение от ' + min.toLocaleString('ru-RU') + ' до ' + max.toLocaleString('ru-RU') + '.'
    } else if (Math.abs(steps - Math.round(steps)) > 1e-7) {
      issue = 'Допустимый шаг ' + step.toLocaleString('ru-RU') + '.'
    }
    input.setCustomValidity(issue)
    return issue
  }
  return (
    <TextInput
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      {...{ name, label, required, placeholder }}
      defaultValue={value?.toString().replace('.', ',') ?? ''}
      error={error || undefined}
      onChange={(event) => {
        validate(event.currentTarget)
        setError('')
      }}
      onBlur={(event) => setError(validate(event.currentTarget))}
      onInvalid={(event) => {
        event.preventDefault()
        const input = event.currentTarget
        setError(validate(input))
        if (input.form?.querySelector('input:invalid, select:invalid, textarea:invalid') === input) input.focus()
      }}
    />
  )
}
export function DayField({
  name = 'date',
  label = 'Дата',
  value,
  required = false,
  min,
  max,
  onDateChange,
  onCommit,
}: {
  name?: string
  label?: string
  value?: string | null
  required?: boolean
  min?: string
  max?: string
  onDateChange?: (date: string) => void
  onCommit?: (date: string) => void
}) {
  const [draft, setDraft] = useState(() => (value ? formatInputDate(value) : ''))
  const [checked, setChecked] = useState(false)
  const date = parseInputDate(draft)
  let error = ''
  if (!draft && required) error = 'Введите дату.'
  else if (draft && !date) error = 'Введите существующую дату в формате дд/мм/гг.'
  else if (date && min && date < min) error = 'Укажите дату не раньше ' + formatInputDate(min) + '.'
  else if (date && max && date > max) error = 'Укажите дату не позже ' + formatInputDate(max) + '.'
  return (
    <>
      <TextInput
        className="day-field"
        label={label}
        required={required}
        inputMode="numeric"
        placeholder="дд/мм/гг"
        value={draft}
        error={checked && error}
        ref={(input) => {
          input?.setCustomValidity(error)
        }}
        onChange={(event) => {
          const input = event.currentTarget
          const text = input.value
          const masked = maskInputDate(text)
          if (text !== masked) {
            const digitsBefore = text.slice(0, input.selectionStart ?? text.length).replace(/\D/g, '').length
            let caret = digitsBefore + Number(digitsBefore > 2) + Number(digitsBefore > 4)
            if (
              (event.nativeEvent as InputEvent).inputType === 'deleteContentForward' &&
              masked === draft &&
              masked[caret] === '/'
            ) {
              caret += 1
            }
            input.value = masked
            input.setSelectionRange(caret, caret)
          }
          setDraft(masked)
          setChecked(false)
          const parsed = parseInputDate(masked)
          if (parsed) onDateChange?.(parsed)
        }}
        onBlur={() => {
          setChecked(true)
          if (date && !error) {
            setDraft(formatInputDate(date))
            onCommit?.(date)
          }
        }}
        onInvalid={(event) => {
          event.preventDefault()
          setChecked(true)
          const input = event.currentTarget
          if (input.form?.querySelector('input:invalid, select:invalid, textarea:invalid') === input)
            input.focus()
        }}
        onKeyDown={(event) => {
          if (onCommit && event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <input type="hidden" name={name} value={date} />
    </>
  )
}
export function Dialog({
  title,
  anchor,
  close,
  children,
}: {
  title: string
  anchor: HTMLElement
  close: () => void
  children: ReactNode
}) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number }>()
  useLayoutEffect(() => {
    const content = body?.closest<HTMLElement>('.mantine-Modal-content')
    if (!content) return
    const margin = 16
    const gap = 8
    function place() {
      if (!content || !anchor.isConnected) return
      const trigger = anchor.getBoundingClientRect()
      const maxTop = Math.max(margin, window.innerHeight - content.offsetHeight - margin)
      const maxLeft = Math.max(margin, document.documentElement.clientWidth - content.offsetWidth - margin)
      const below = trigger.bottom + gap
      const above = trigger.top - content.offsetHeight - gap
      const top = below <= maxTop ? Math.max(margin, below) : above >= margin ? above : maxTop
      const left = Math.min(Math.max(margin, trigger.left), maxLeft)
      setPosition((previous) => previous?.top === top && previous.left === left ? previous : { top, left })
    }
    place()
    const resize = new ResizeObserver(place)
    resize.observe(content)
    window.addEventListener('resize', place)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [anchor, body])
  return (
    <Modal
      opened
      onClose={close}
      title={title}
      closeButtonProps={{ 'aria-label': 'Закрыть' }}
      overlayProps={{ backgroundOpacity: 0.24 }}
      transitionProps={{ transition: 'fade', duration: 120 }}
      styles={{
        inner: position && {
          justifyContent: 'flex-start',
          paddingBlockStart: position.top,
          paddingInlineStart: position.left,
          paddingBlockEnd: 16,
          paddingInlineEnd: 16,
        },
        content: { maxHeight: 'calc(100dvh - 32px)' },
      }}
    >
      <div ref={setBody}>{children}</div>
    </Modal>
  )
}
