import { useRef, type KeyboardEventHandler, type MouseEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { galleryPath, prepareBludo, prepareGallery } from '../photoDiaryScreen'
import { isDesktop } from '../store'
import { KulturaMark } from './BludoControls'
import './bludo-transition.css'

export function BludoTransition({ children, onKeyDownCapture }: {
  children: ReactNode
  onKeyDownCapture: KeyboardEventHandler<HTMLDivElement>
}) {
  const layer = useRef<HTMLDivElement>(null)
  const emblem = useRef<HTMLDivElement>(null)
  const active = useRef<Animation[] | null>(null)
  const navigate = useNavigate()

  async function onClick(event: MouseEvent<HTMLDivElement>) {
    if (!isDesktop || event.defaultPrevented || event.button !== 0 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const link = event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>('a[data-bludo-motion]') : null
    const cover = layer.current
    const mark = emblem.current
    if (!link || !cover || !mark || window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        typeof cover.animate !== 'function') return
    event.preventDefault()
    const from = window.location.pathname
    const to = link.pathname
    const destination = to + link.search + link.hash
    if (cover.dataset.phase === 'cover' || from === to) return
    const direction = link.dataset.bludoMotion === 'enter' ? 1 : -1
    const keyboard = event.detail === 0
    const prepare = direction === 1 ? (galleryPath.test(to) ? prepareGallery() : prepareBludo()) : undefined
    const interrupted = active.current
    const coverStart = interrupted ? getComputedStyle(cover).opacity : 0
    const markStart = interrupted
      ? { transform: getComputedStyle(mark).transform, opacity: getComputedStyle(mark).opacity }
      : { transform: 'scale(.9)', opacity: 0 }
    const animations: Animation[] = []
    active.current = animations
    interrupted?.forEach(animation => animation.cancel())

    cover.dataset.direction = direction === 1 ? 'enter' : 'exit'
    cover.dataset.phase = 'cover'
    cover.hidden = false
    const duration = interrupted ? 90 : 180
    const reveal = interrupted ? 210 : 300
    const coverIn = cover.animate([{ opacity: coverStart }, { opacity: 1 }],
      { duration, easing: 'cubic-bezier(.25,.65,.4,1)', fill: 'forwards' })
    const markIn = mark.animate([markStart, { transform: 'scale(1)', opacity: 1 }],
      { duration, easing: 'cubic-bezier(.2,.65,.35,1)', fill: 'forwards' })
    animations.push(coverIn, markIn)

    try {
      await Promise.all([coverIn.finished, markIn.finished, prepare])
      if (window.location.pathname !== from) return
      navigate(destination)
      cover.dataset.phase = 'reveal'
      const coverOut = cover.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: reveal, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' })
      const markOut = mark.animate([
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(1.05)', opacity: 0 },
      ], { duration: reveal, easing: 'cubic-bezier(.3,0,.4,1)', fill: 'both' })
      animations.push(coverOut, markOut)
      await Promise.all([coverOut.finished, markOut.finished])
      if (keyboard && window.location.pathname === to) {
        document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
      }
    } catch {
      if (active.current === animations && window.location.pathname === from) navigate(destination)
    } finally {
      if (active.current === animations) {
        active.current = null
        cover.hidden = true
        delete cover.dataset.phase
        for (const animation of animations) animation.cancel()
      }
    }
  }

  return <div onClickCapture={onClick} onKeyDownCapture={onKeyDownCapture}>
    {children}
    {isDesktop && <div ref={layer} className="bludo-transition" hidden aria-hidden="true">
      <div ref={emblem} className="bludo-transition-emblem"><KulturaMark /></div>
    </div>}
  </div>
}
