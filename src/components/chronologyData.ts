import { useEffect, useMemo, useRef, useState } from 'react'
import { dayNumber, dayString, utcDay } from '../../shared/calendar'
import { formatDate, parseDate } from '../dates'
import type { ChronologySlice } from '../domain'
import { api } from '../store'

const blockSize = 180
export { dayNumber, dayString }

export type ChronologyScale = 'day' | 'week' | 'month'

export function scaleIndex(scale: ChronologyScale, day: number) {
  if (scale === 'day') return day
  if (scale === 'week') return Math.floor((day - 4) / 7)
  const date = utcDay(day)
  return date.getUTCFullYear() * 12 + date.getUTCMonth()
}

export function scaleStart(scale: ChronologyScale, index: number) {
  if (scale === 'day') return index
  if (scale === 'week') return index * 7 + 4
  return dayNumber(String(Math.floor(index / 12)).padStart(4, '0') + '-' +
    String(index % 12 + 1).padStart(2, '0') + '-01')
}

const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' })
const monthName = new Intl.DateTimeFormat('ru-RU', { month: 'short' })
const shortNumber = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit' })
export const fullDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full' })

export function scaleLabel(scale: ChronologyScale, date: string): [string, string] {
  const value = parseDate(date)
  if (scale === 'month') return [monthName.format(value), date.slice(0, 4)]
  if (scale === 'week') return [shortNumber.format(value), monthName.format(value)]
  return [date.slice(8), date.endsWith('-01') ? monthName.format(value) : weekday.format(value)]
}

function byDate<T extends { date: string }>(values: T[]) {
  const days = new Map<string, T[]>()
  for (const entry of values) {
    const entries = days.get(entry.date)
    if (entries) entries.push(entry)
    else days.set(entry.date, [entry])
  }
  return days
}

function indexSlice(slice: ChronologySlice) {
  return {
    workouts: byDate(slice.workouts),
    measurements: byDate(slice.measurements),
    recovery: new Map(slice.recovery.map((item) => [item.date, item])),
    overrides: byDate(slice.supplementOverrides),
    complete: new Set(slice.nutritionDays),
    insights: slice.insights,
  }
}

export function useChronology(from: number, to: number, revision: number, targetDay: number | null) {
  const [sections, setSections] = useState(new Map<string, ReturnType<typeof indexSlice> | Error>())
  const pending = useRef(new Set<string>())
  const first = Math.floor(from / blockSize)
  const last = Math.floor(to / blockSize)
  const target = targetDay === null ? first : Math.floor(targetDay / blockSize)

  useEffect(() => {
    const blocks = Array.from({ length: last - first + 1 }, (_, index) => first + index)
    if (target < first || target > last) blocks.unshift(target)
    for (const block of blocks) {
      const key = revision + ':' + block
      if (sections.has(key) || pending.current.has(key)) continue
      pending.current.add(key)
      const from = dayString(block * blockSize)
      const to = dayString((block + 1) * blockSize - 1)
      const store = (entry: ReturnType<typeof indexSlice> | Error) => {
        pending.current.delete(key)
        setSections((current) => new Map([...current, [key, entry] as const].slice(-18)))
      }
      void api<ChronologySlice>('chronology?' + new URLSearchParams({ from, to }))
        .then(indexSlice)
        .then(store, store)
    }
  }, [first, last, revision, sections, target])

  return useMemo(() => ({
    get(date: string) {
      const block = sections.get(revision + ':' + Math.floor(dayNumber(date) / blockSize))
      if (!block || block instanceof Error) return block
      return {
        workouts: block.workouts.get(date) ?? [],
        measurements: block.measurements.get(date) ?? [],
        recovery: block.recovery.get(date),
        overrides: block.overrides.get(date) ?? [],
        complete: block.complete.has(date),
        insights: block.insights[date],
      }
    },
    retry() {
      setSections((current) => new Map([...current].filter(([, value]) => !(value instanceof Error))))
    },
  }), [revision, sections])
}

export type ChronologyDay = Exclude<ReturnType<ReturnType<typeof useChronology>['get']>, Error | undefined>

export function periodLabel(from: number, to: number, scale: ChronologyScale) {
  if (scale === 'month') return monthName.format(parseDate(dayString(from))) + ' ' + dayString(from).slice(0, 4)
  return formatDate(dayString(from), true) + ' – ' + formatDate(dayString(to), true)
}
