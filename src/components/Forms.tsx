import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button, Modal, TextInput } from '@mantine/core'
import { formatInputDate, maskInputDate, parseInputDate } from '../dates'
const formControl = 'input:not([type=hidden]), textarea, select'

export class InvalidFields extends Error {
  constructor(public fields: string[]) { super() }
}

function markInvalid(field: HTMLElement) {
  field.setAttribute('aria-invalid', 'true')
}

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
  accentRemove = false,
  secondary,
  saveDisabled = false,
  actionsDisabled = false,
  reserveRemove = false,
}: {
  children: ReactNode
  submit: (data: FormData) => Promise<void>
  label?: string
  remove?: () => Promise<void>
  accentRemove?: boolean
  secondary?: { label: string; run: () => Promise<void> }
  saveDisabled?: boolean
  actionsDisabled?: boolean
  reserveRemove?: boolean
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  async function run(perform: () => Promise<void>) {
    if (lock.current || actionsDisabled) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await perform()
    } catch (e) {
      const fields = (e as InvalidFields).fields
      const controls = form.current?.querySelectorAll<HTMLElement>(formControl)
      const invalid = fields && Array.from(controls ?? []).filter((field) =>
        fields.includes(field.getAttribute('data-field') ?? field.getAttribute('name') ?? ''))
      if (invalid && invalid.length) invalid.forEach(markInvalid)
      else setError((e as Error).message || 'Не удалось сохранить.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return (
    <form
      ref={form}
      aria-busy={busy}
      onInvalid={(event) => {
        event.preventDefault()
        if (event.target instanceof HTMLElement) markInvalid(event.target)
        setError('')
      }}
      onInput={(event) => {
        if (event.target instanceof HTMLElement) event.target.removeAttribute('aria-invalid')
        setError('')
      }}
      onSubmit={(event) => {
        event.preventDefault()
        if (saveDisabled) return
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(formControl))
        const blank = controls.filter((field) => !field.disabled && field.required && field.type !== 'password' && !field.value.trim())
        if (blank.length) {
          blank.forEach(markInvalid)
          return
        }
        const data = new FormData(event.currentTarget)
        void run(() => submit(data))
      }}
    >
      <fieldset className="form-body" inert={busy}>
        {children}
      </fieldset>
      <div className="actions form-actions">
        <Button type="submit" aria-disabled={busy || undefined} disabled={actionsDisabled || saveDisabled}>
          {label}
        </Button>
        {secondary && (
          <Button type="button" variant="default" aria-disabled={busy || undefined}
            disabled={actionsDisabled} onClick={() => void run(secondary.run)}>
            {secondary.label}
          </Button>
        )}
        {(remove || reserveRemove) && (
          <Button
            type="button"
            className="delete-button"
            data-accent={accentRemove || undefined}
            data-reserved={!remove || undefined}
            aria-disabled={busy || undefined}
            disabled={!remove || actionsDisabled}
            onClick={remove ? () => void run(remove) : undefined}
          >
            Удалить
          </Button>
        )}
      </div>
      {error && <p className="error-line form-error" role="alert">{error}</p>}
    </form>
  )
}
export function Field({
  name, label, value, min = 0.1, max = 1000, step = 0.1, required = false, disabled, text, onTextChange, ariaLabel,
}: {
  name: string
  label?: string
  ariaLabel?: string
  value?: number | null
  min?: number
  max?: number
  step?: number
  required?: boolean
  disabled?: boolean
  text?: string
  onTextChange?: (value: string) => void
}) {
  const integer = step === 1
  const validate = (input: HTMLInputElement) => {
    const raw = input.value.trim()
    const number = Number(raw.replace(',', '.'))
    const steps = (number - min) / step
    const valid = !raw ? !required : (integer ? /^-?\d+$/ : /^-?(?:\d+(?:,\d+)?|,\d+)$/).test(raw) &&
      number >= min && number <= max && Math.abs(steps - Math.round(steps)) < 1e-7
    input.setCustomValidity(valid ? '' : ' ')
  }
  return (
    <TextInput
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      {...{ name, label, required, disabled }}
      aria-label={ariaLabel}
      maxLength={16}
      {...(text === undefined ? { defaultValue: value?.toString().replace('.', ',') ?? '' } : { value: text })}
      ref={(input) => { if (input) validate(input) }}
      onChange={(event) => {
        const input = event.currentTarget
        const caret = input.selectionStart
        if (input.value.includes('.')) {
          input.value = input.value.replaceAll('.', ',')
          input.setSelectionRange(caret, caret)
        }
        validate(input)
        onTextChange?.(input.value)
      }}
      onBlur={(event) => {
        const input = event.currentTarget
        validate(input)
        if (!input.validity.valid) markInvalid(input)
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
  const invalid = !draft ? required : !date || Boolean(min && date < min) || Boolean(max && date > max)
  return (
    <>
      <TextInput
        className="day-field"
        label={label}
        required={required}
        inputMode="numeric"
        value={draft}
        data-field={name}
        error={checked && invalid}
        ref={(input) => {
          input?.setCustomValidity(invalid ? ' ' : '')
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
              masked[caret] === '.'
            ) {
              caret += 1
            }
            input.value = masked
            input.setSelectionRange(caret, caret)
          }
          setDraft(masked)
          setChecked(false)
          const parsed = parseInputDate(masked)
          onDateChange?.(parsed)
        }}
        onBlur={() => {
          setChecked(true)
          if (date && !invalid) {
            setDraft(formatInputDate(date))
            onCommit?.(date)
          }
        }}
        onInvalid={(event) => {
          event.preventDefault()
          setChecked(true)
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
  overlayShortcut,
}: {
  title: ReactNode
  anchor: HTMLElement
  close: () => void
  children: ReactNode
  overlayShortcut?: RefObject<HTMLButtonElement | null>
}) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number; maxHeight: number }>()
  useLayoutEffect(() => {
    const content = body?.closest<HTMLElement>('.mantine-Modal-content')
    if (!content) return
    const margin = 16
    const gap = 8
    function place() {
      if (!content || !anchor.isConnected) return
      const trigger = anchor.getBoundingClientRect()
      const height = Math.min(content.scrollHeight, window.innerHeight - 2 * margin)
      const maxTop = Math.max(margin, window.innerHeight - height - margin)
      const maxLeft = Math.max(margin, document.documentElement.clientWidth - content.offsetWidth - margin)
      const below = trigger.bottom + gap
      const above = trigger.top - height - gap
      const top = below <= maxTop ? Math.max(margin, below) : above >= margin ? above : maxTop
      const left = Math.min(Math.max(margin, trigger.left), maxLeft)
      const maxHeight = window.innerHeight - top - margin
      setPosition({ top, left, maxHeight })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [anchor, body])
  function closeIfIdle() {
    if (!body?.querySelector('form[aria-busy="true"]')) close()
  }
  function shortcutAt(x: number, y: number) {
    const button = overlayShortcut?.current
    const rect = button?.getBoundingClientRect()
    return rect && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom ? button : null
  }
  return (
    <Modal
      opened
      closeOnEscape={false}
      closeOnClickOutside={!overlayShortcut}
      trapFocus={false}
      returnFocus={false}
      onClose={closeIfIdle}
      title={title}
      closeButtonProps={{ 'aria-label': 'Закрыть' }}
      overlayProps={{
        backgroundOpacity: 0.24,
        onPointerDown: overlayShortcut && ((event) => {
          if (shortcutAt(event.clientX, event.clientY)) event.preventDefault()
        }),
        onClick: overlayShortcut && ((event) => {
          const button = shortcutAt(event.clientX, event.clientY)
          if (button) button.click()
          else closeIfIdle()
        }),
      }}
      transitionProps={{ transition: 'fade', duration: 120 }}
      styles={{
        inner: position && {
          justifyContent: 'flex-start',
          paddingBlockStart: position.top,
          paddingInlineStart: position.left,
          paddingBlockEnd: 16,
          paddingInlineEnd: 16,
        },
        content: { maxHeight: position?.maxHeight ?? 'calc(100dvh - 32px)' },
      }}
    >
      <div ref={setBody}>{children}</div>
    </Modal>
  )
}
