import { memo, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { PhotoImport, PhotoEntry, BludoBridge } from '../../shared/bludo'
import { BludoDialog, BludoIcon, closeBludoDialog, KulturaMark, PhotoThumb } from './BludoControls'
import { BludoPicker, type PhotoSource } from './BludoPicker'
import { DayField } from '../components/Forms'
import { progressScreen } from '../trainingScreens'
import { formatInputDate } from '../dates'
import { api } from '../store'
import './bludo.css'
import './photo-diary.css'

declare global { interface Window { kulturaBludo?: BludoBridge } }

type Library = { entries: PhotoEntry[]; unavailable: number }
type Modal =
  | { kind: 'picker' }
  | { kind: 'import'; done: number; total: number }
  | { kind: 'dates'; entries: PhotoEntry[] }
  | { kind: 'trash'; entry: PhotoEntry }

const newestFirst = (a: PhotoEntry, b: PhotoEntry) =>
  b.date.localeCompare(a.date) || b.addedAt - a.addedAt || a.id.localeCompare(b.id)
const message = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить действие.'

const PhotoCard = memo(function PhotoCard({ entry, index, endpoint, open }: {
  entry: PhotoEntry
  index: number
  endpoint: string
  open: (modal: Modal) => void
}) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const decode = async (image: HTMLImageElement) => {
    try {
      await image.decode()
      if (!image.isConnected) return
      setState('ready')
    } catch {
      setState('failed')
    }
  }
  return <div className="photo-diary-slot">
    <button className="photo-diary-photo" type="button" data-print={state}
      style={{ aspectRatio: entry.ratio, width: endpoint === 'bludo' ? '100%' : 'min(100%, calc(69cqh * ' + entry.ratio + '))' }}
      aria-label={'Открыть фото от ' + formatInputDate(entry.date)} onClick={() => open({ kind: 'trash', entry })}>
      <img alt="" draggable={false} src={'/api/' + endpoint + '/preview?id=' + entry.id}
        loading={index < (endpoint === 'bludo' ? 1 : 6) ? 'eager' : 'lazy'} decoding="async"
        fetchPriority={index < (endpoint === 'bludo' ? 1 : 3) ? 'high' : 'low'}
        onLoad={event => void decode(event.currentTarget)} onError={() => setState('failed')} />
      {state === 'failed' && <span>Снимок недоступен</span>}
      <time dateTime={entry.date}>{formatInputDate(entry.date.slice(2))}</time>
    </button>
  </div>
})

export function PhotoDiary({ endpoint, title, returnTo }: { endpoint: 'bludo' | 'progress-photos'; title: string; returnTo: string }) {
  const [library, setLibrary] = useState<Library>()
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [modal, setModal] = useState<Modal>()
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const dragDepth = useRef(0)
  const working = useRef(false)
  const canImport = Boolean(library && !modal && !busy)

  function load(signal?: AbortSignal) {
    setLoadError('')
    const timeout = AbortSignal.timeout(15000)
    void api<Library>(endpoint, undefined, signal ? AbortSignal.any([signal, timeout]) : timeout).then(value => {
      if (!signal?.aborted) setLibrary(value)
    }).catch(error => {
      if (!signal?.aborted) setLoadError(message(error))
    })
  }

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    heading.current?.focus({ preventScroll: true })
    return () => {
      controller.abort()
    }
  }, [])

  useEffect(() => {
    if (!canImport) return
    const key = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLowerCase() === 'o' && !heading.current?.closest('[inert]')) {
        event.preventDefault()
        setModal({ kind: 'picker' })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [canImport])

  function dismiss() {
    return closeBludoDialog(dialog, () => {
      setFormError('')
      setModal(undefined)
    })
  }

  function update(entries: PhotoEntry[]) {
    const changed = new Set(entries.map(entry => entry.id))
    setLibrary(current => current && {
      ...current,
      entries: [...current.entries.filter(entry => !changed.has(entry.id)), ...entries].sort(newestFirst),
    })
  }

  async function importPhotos(input: PhotoSource[] | File[]) {
    if (!input.length || working.current) return
    working.current = true
    setBusy(true)
    setNotice('')
    setFormError('')
    const entries: PhotoEntry[] = []
    const failed: string[] = []
    try {
      const sources = input[0] instanceof File
        ? (await window.kulturaBludo?.drop(...input as File[]) ?? []).map(({ id }) => ({ kind: 'file' as const, id }))
        : input as PhotoSource[]
      if (!sources.length) throw new Error('Не удалось открыть выбранные файлы.')
      setModal({ kind: 'import', done: 0, total: sources.length })
      for (const [index, source] of sources.entries()) {
        try {
          const result = await api<PhotoImport>(endpoint + '/import', source)
          if (result.entry) entries.push(result.entry)
          else failed.push(result.name + ' — ' + (result.error ?? 'Не удалось добавить.'))
        } catch (error) {
          failed.push(message(error))
        }
        setModal({ kind: 'import', done: index + 1, total: sources.length })
      }
      if (entries.length) {
        update(entries)
        setModal({ kind: 'dates', entries })
      } else await dismiss()
      if (failed.length) setNotice(failed.join(' '))
    } catch (error) {
      setNotice(message(error))
      await dismiss()
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  function changeDates(event: FormEvent<HTMLFormElement>, entries: PhotoEntry[]) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void saveDates(entries.map(({ id }) => ({ id, date: String(values.get(id) ?? '') })))
  }

  async function saveDates(dates: { id: string; date: string }[]) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setFormError('')
    try {
      update(await api<PhotoEntry[]>(endpoint + '/dates', dates))
      await dismiss()
    } catch (error) {
      setFormError(message(error))
      load()
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  async function trash(entry: PhotoEntry) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setFormError('')
    try {
      await api(endpoint + '/trash', { id: entry.id })
      setLibrary(current => current && { ...current, entries: current.entries.filter(photo => photo.id !== entry.id) })
      await dismiss()
      requestAnimationFrame(() => addButton.current?.focus({ preventScroll: true }))
    } catch (error) {
      setFormError(message(error))
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  function drop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (canImport) void importPhotos(Array.from(event.dataTransfer.files))
  }

  const dateEntries = modal?.kind === 'dates' ? modal.entries : []
  return <section className={'bludo photo-diary-gallery' + (endpoint === 'bludo' ? ' photo-diary-single' : '')} aria-label={title}
    onDragEnter={event => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      dragDepth.current++
      if (canImport) setDragging(true)
    }}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = canImport ? 'copy' : 'none'
    }}
    onDragLeave={() => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (!dragDepth.current) setDragging(false)
    }}
    onDrop={drop}>
    {(notice || Boolean(library?.unavailable)) && <div className="photo-diary-notice bludo-error" role="status">
      {notice || 'Недоступных фотографий: ' + library?.unavailable}
      {notice && <button type="button" className="bludo-button" onClick={() => setNotice('')}>Закрыть</button>}
    </div>}
    <div className="photo-diary-feed bludo-scroll" aria-label="Фотографии" aria-busy={!library && !loadError} tabIndex={0}>
      <div className="photo-diary-header-row">
        <header className="bludo-header photo-diary-header">
          <div className="bludo-heading">
            <h1 ref={heading} tabIndex={-1}>{title}<span className="photo-diary-title-dot" aria-hidden="true">.</span></h1>
            <div className="bludo-header-actions">
              <button ref={addButton} type="button" className="bludo-button bludo-primary" disabled={!canImport}
                onClick={() => setModal({ kind: 'picker' })}>Добавить</button>
              <Link className="bludo-button" to={returnTo} data-bludo-motion="exit"
                onPointerEnter={endpoint === 'progress-photos' ? progressScreen.preload : undefined} onFocus={endpoint === 'progress-photos' ? progressScreen.preload : undefined}>Выйти</Link>
            </div>
          </div>
        </header>
      </div>
      {loadError ? <div className="bludo-center" role="alert"><BludoIcon name="warning" />
        <p>{loadError}</p><button type="button" className="bludo-button" onClick={() => load()}>Повторить</button>
      </div> : !library ? <div className="bludo-center" role="status">Загружаем фотографии…</div> :
        !library.entries.length ? <div className="bludo-center bludo-empty">
          <KulturaMark /><h2>Добавьте первое фото</h2>
          <p>Перетащите снимки сюда или нажмите «Добавить»</p>
        </div> : library.entries.map((entry, index) =>
          <PhotoCard key={entry.id} entry={entry} index={index} endpoint={endpoint} open={setModal} />)}
    </div>
    {dragging && <div className="bludo-drop"><span><BludoIcon name="photo" />Отпустите, чтобы добавить фото</span></div>}
    {modal && <BludoDialog key={modal.kind} dialog={dialog}
      presentation={modal.kind}
      dismiss={() => { if (modal.kind === 'dates') void saveDates(modal.entries.map(({ id, date }) => ({ id, date }))); else void dismiss() }} locked={busy}>
      {modal.kind === 'picker' && <BludoPicker dismiss={dismiss} commit={input => void importPhotos(input)} />}
      {modal.kind === 'import' && <div className="bludo-importing" role="status">
        <i className="bludo-spinner" /><span id="bludo-dialog-title">Добавляем фото: {modal.done} из {modal.total}</span>
      </div>}
      {modal.kind === 'trash' && <>
        <h2 id="bludo-dialog-title">Удалить фотографию?</h2>
        {formError && <p className="bludo-error" role="alert">{formError}</p>}
        <footer className="bludo-dialog-footer">
          <button type="button" className="bludo-button" disabled={busy} onClick={dismiss}>Отмена</button>
          <button type="button" className="bludo-button bludo-primary" disabled={busy} onClick={() => void trash(modal.entry)}>Удалить</button>
        </footer>
      </>}
      {dateEntries.length > 0 && <form className="photo-diary-dates" onSubmit={event => changeDates(event, dateEntries)}>
        <h2 id="bludo-dialog-title">{dateEntries.length > 1 ? 'Даты снимков' : 'Дата снимка'}</h2>
        <div className="photo-diary-date-fields bludo-scroll">
          {dateEntries.map((entry, index) => <div className="photo-diary-date-field" key={entry.id}>
            {dateEntries.length > 1 && <PhotoThumb src={'/api/' + endpoint + '/preview?id=' + entry.id} />}
            <DayField name={entry.id} label={dateEntries.length > 1 ? 'Дата фото ' + (index + 1) : 'Дата'}
              value={entry.date} required />
          </div>)}
        </div>
        {formError && <p className="bludo-error" role="alert">{formError}</p>}
        <footer className="bludo-dialog-footer photo-diary-date-actions">
          <button type="submit" className="bludo-button bludo-primary" disabled={busy}>Сохранить</button>
        </footer>
      </form>}
    </BludoDialog>}
  </section>
}
