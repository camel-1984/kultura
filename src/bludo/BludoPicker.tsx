import { useCallback, useEffect, useRef, useState } from 'react'
import type { GalleryResult } from '../../shared/bludo'
import { api } from '../store'
import { BludoIcon, PhotoThumb } from './BludoControls'

const galleryDate = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' })

export type PhotoSource = { kind: 'file' | 'gallery'; id: string }

function Gallery({ selected, toggle }: { selected: Set<string>; toggle: (id: string) => void }) {
  const [result, setResult] = useState<GalleryResult>()
  const [error, setError] = useState(false)
  const [more, setMore] = useState(false)
  const [nextOffset, setNextOffset] = useState(0)
  const [requestedPreviews, setRequestedPreviews] = useState(() => new Set<string>())
  const viewport = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const pending = useRef<AbortController | null>(null)
  const load = useCallback((offset = 0) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setError(false)
    if (offset) setMore(true)
    void api<GalleryResult>('bludo/gallery?offset=' + offset, undefined, controller.signal)
      .then(page => {
        if (controller.signal.aborted) return
        setNextOffset(page.items.length ? offset + page.items.length : page.total)
        setResult(current => {
          if (!offset || !current || !page.allowed) return page
          const existing = new Set(current.items.map(item => item.id))
          return { ...page, items: [...current.items, ...page.items.filter(item => !existing.has(item.id))] }
        })
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => {
        if (pending.current === controller) pending.current = null
        if (!controller.signal.aborted) setMore(false)
      })
  }, [])
  useEffect(() => {
    load()
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [load])
  useEffect(() => {
    if (!error && result?.allowed !== false) return
    const refresh = () => load(result?.allowed ? nextOffset : 0)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [error, result?.allowed, nextOffset, load])
  useEffect(() => {
    const element = sentinel.current
    if (!element || more || error) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) load(nextOffset)
    }, { root: element.parentElement, rootMargin: '0px 0px 100px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [result, nextOffset, more, error, load])

  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const observer = new IntersectionObserver(changes => {
      const visible: string[] = []
      for (const change of changes) {
        if (!change.isIntersecting) continue
        const tile = change.target as HTMLButtonElement
        const id = tile.dataset.previewId
        if (id) visible.push(id)
        observer.unobserve(tile)
      }
      if (visible.length) setRequestedPreviews(current => new Set([...current, ...visible]))
    }, { root: element, rootMargin: '72px 0px' })
    for (const tile of element.querySelectorAll('[data-preview-id]')) observer.observe(tile)
    return () => observer.disconnect()
  }, [result])

  if (error && !result) return <div className="bludo-picker-message" role="alert">
    <BludoIcon name="warning" /> Не удалось открыть медиатеку
  </div>
  if (!result) return <p className="bludo-picker-message" role="status">Открываем медиатеку…</p>
  if (!result.allowed) return <div className="bludo-picker-message">
    <BludoIcon name="photo" />
    <strong>Нет доступа к медиатеке</strong>
    <span>Разрешение настраивается в macOS: «Конфиденциальность и безопасность» → «Фото».</span>
  </div>
  if (!result.items.length) return <p className="bludo-picker-message">В медиатеке нет доступных фотографий</p>
  return <div ref={viewport} className="bludo-gallery bludo-scroll" aria-label="Фотографии в медиатеке">
    <div className="bludo-gallery-grid">
      {result.items.map(({ id, date }, index) =>
        <button className="bludo-gallery-item" type="button" key={id} aria-pressed={selected.has(id)}
          aria-label={date === null ? 'Фотография ' + (index + 1) :
            galleryDate.format(date * 1000)}
          data-preview-id={requestedPreviews.has(id) ? undefined : id} onClick={() => toggle(id)}>
          <BludoIcon name="photo" />
          {requestedPreviews.has(id) && <PhotoThumb src={'/api/bludo/gallery-preview?id=' + encodeURIComponent(id)} eager />}
          {selected.has(id) && <i className="bludo-gallery-check"><BludoIcon name="check" /></i>}
        </button>)}
    </div>
    {nextOffset < result.total && <div ref={sentinel} className="bludo-gallery-end" role={more || error ? 'status' : undefined}>
      {more ? 'Загружаем…' : error ? 'Не удалось загрузить остальные фотографии.' : null}
    </div>}
  </div>
}

export function BludoPicker({ commit, dismiss }: { commit: (sources: PhotoSource[]) => void; dismiss: () => void }) {
  const [selected, setSelected] = useState(() => new Set<string>())
  function toggle(id: string) {
    setSelected(previous => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  return <>
    <h2 id="bludo-dialog-title">Добавить фотографии</h2>
    <div className="bludo-picker"><Gallery selected={selected} toggle={toggle} /></div>
    <footer className="bludo-dialog-footer bludo-picker-footer">
      <button type="button" className="bludo-button" onClick={dismiss}>Отмена</button>
      <button type="button" className="bludo-button bludo-primary" disabled={!selected.size}
        onClick={() => commit(Array.from(selected, id => ({ kind: 'gallery', id })))}>Добавить</button>
    </footer>
  </>
}
