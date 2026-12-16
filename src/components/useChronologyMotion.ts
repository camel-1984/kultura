import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isDesktop } from '../store'
import { scaleIndex, scaleStart, type ChronologyScale } from './chronologyData'

const steps = { day: 66, week: 92, month: 106 }
const reducedMotion = '(prefers-reduced-motion: reduce)'
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

type Destination = { date: number; left: number; sliding: boolean }

export function useChronologyMotion(scale: ChronologyScale, start: number, end: number) {
  const rail = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [selection, setSelection] = useState(end)
  const [visibleDate, setVisibleDate] = useState(end)
  const [targetDay, setTargetDay] = useState<number | null>(null)
  const destination = useRef<Destination | null>(null)
  const veil = useRef<Animation | null>(null)
  const previousEnd = useRef(end)
  const followToday = isDesktop && selection === previousEnd.current && targetDay === null
  const date = clamp(followToday ? end : selection, start, end)
  const exactDate = useRef(date)
  exactDate.current = date
  const firstIndex = scaleIndex(scale, start)
  const lastIndex = scaleIndex(scale, end)
  const index = scaleIndex(scale, date)
  const visibleIndex = scaleIndex(scale, clamp(visibleDate, start, end))
  const step = steps[scale]

  const complete = useCallback((trip: Destination) => {
    if (destination.current !== trip) return
    destination.current = null
    setTargetDay(null)
    setVisibleDate(trip.date)
    setSelection(trip.date)
  }, [])

  function cancelNavigation(stopScroll = true) {
    if (!destination.current && !veil.current) return
    const element = rail.current
    if (stopScroll && destination.current && element) element.scrollTo({ left: element.scrollLeft, behavior: 'instant' })
    destination.current = null
    setTargetDay(null)
    veil.current?.cancel()
    veil.current = null
  }

  function go(next: number) {
    const element = rail.current
    if (!element) return
    const selected = clamp(next, start, end)
    const left = (scaleIndex(scale, selected) - firstIndex) * step

    const delta = left - element.scrollLeft
    if (Math.abs(delta) < 0.5 || window.matchMedia(reducedMotion).matches) {
      cancelNavigation()
      element.scrollTo({ left, behavior: 'instant' })
      setVisibleDate(selected)
      setSelection(selected)
      return
    }

    const approach = Math.min(4, Math.max(2, Math.floor(width / (3 * step)) - 1))
    const nearby = Math.abs(delta) <= (approach + 3) * step
    const opacity = veil.current ? Number(getComputedStyle(element).opacity) : 1
    cancelNavigation(!nearby)
    const trip = { date: selected, left, sliding: false }
    destination.current = trip
    setTargetDay(selected)

    const slide = () => {
      if (destination.current !== trip) return
      trip.sliding = true
      const finished = element.scrollTo({ left, behavior: 'smooth' }) as Promise<void> | undefined
      if (finished) void finished.then(() => {
        if (Math.abs(element.scrollLeft - left) < 0.5) complete(trip)
      })
    }

    if (nearby) {
      if (opacity < 1) {
        const fadeIn = element.animate({ opacity: [opacity, 1] }, { duration: 160, easing: 'ease-out' })
        veil.current = fadeIn
        fadeIn.onfinish = () => { if (veil.current === fadeIn) veil.current = null }
      }
      slide()
      return
    }

    const fadeOut = element.animate({ opacity: [opacity, 0] }, { duration: 100, easing: 'ease-out', fill: 'forwards' })
    veil.current = fadeOut
    fadeOut.onfinish = () => {
      if (destination.current !== trip) return
      const entry = (left / step - Math.sign(delta) * approach) * step
      element.scrollTo({ left: entry, behavior: 'instant' })
      setVisibleDate(clamp(scaleStart(scale, firstIndex + Math.round(entry / step)), start, end))
      fadeOut.cancel()
      const fadeIn = element.animate({ opacity: [0, 1] }, { duration: 210, easing: 'ease-out' })
      veil.current = fadeIn
      fadeIn.onfinish = () => { if (veil.current === fadeIn) veil.current = null }
      requestAnimationFrame(slide)
    }
  }

  function move(slot: number) {
    const next = clamp(slot, firstIndex, lastIndex)
    const trip = destination.current
    if (trip && next === scaleIndex(scale, trip.date)) return
    go(next === index ? date : scaleStart(scale, next))
  }

  function advance(by: number) {
    move((destination.current ? scaleIndex(scale, destination.current.date) : visibleIndex) + by)
  }

  useLayoutEffect(() => {
    const element = rail.current!
    const measure = () => setWidth(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const selected = exactDate.current
    if (previousEnd.current !== end) {
      previousEnd.current = end
      setSelection(selected)
    }
    destination.current = null
    veil.current?.cancel()
    veil.current = null
    setTargetDay(null)
    setVisibleDate(selected)
    rail.current!.scrollTo({ left: (scaleIndex(scale, selected) - firstIndex) * step, behavior: 'instant' })
    return () => {
      destination.current = null
      veil.current?.cancel()
    }
  }, [scale, start, end, firstIndex, step])

  useEffect(() => {
    const element = rail.current!
    const supportsScrollEnd = 'onscrollend' in element
    let frame = 0
    let timeout: number | undefined

    const currentIndex = () => clamp(firstIndex + Math.round(element.scrollLeft / step), firstIndex, lastIndex)
    const updateDate = (current: number, next: number) =>
      scaleIndex(scale, clamp(current, start, end)) === next ? current : clamp(scaleStart(scale, next), start, end)

    function sync() {
      frame = 0
      const next = currentIndex()
      setVisibleDate((current) => updateDate(current, next))
    }

    function settle() {
      const trip = destination.current
      if (trip?.sliding && Math.abs(trip.left - element.scrollLeft) < 0.5) complete(trip)
    }

    function scroll() {
      if (!frame) frame = requestAnimationFrame(sync)
      if (!supportsScrollEnd) {
        window.clearTimeout(timeout)
        timeout = window.setTimeout(settle, 140)
      }
    }

    element.addEventListener('scroll', scroll, { passive: true })
    element.addEventListener('scrollend', settle)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      element.removeEventListener('scroll', scroll)
      element.removeEventListener('scrollend', settle)
    }
  }, [scale, start, end, firstIndex, lastIndex, step, complete])

  return { rail, width, date, index, visibleIndex, firstIndex, lastIndex, step, targetDay, go, move, advance }
}
