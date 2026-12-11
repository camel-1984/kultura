import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { dayNumber, dayString, utcDay } from '../../shared/calendar'
import { formatDate, parseDate } from '../dates'
import { useStore } from '../store'
import { chronologyBlockSize } from '../chronologyCache'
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

export function scaleLabel(scale: ChronologyScale, date: string): [string, string] {
  const value = parseDate(date)
  if (scale === 'month') return [monthName.format(value), date.slice(0, 4)]
  if (scale === 'week') return [shortNumber.format(value), monthName.format(value)]
  return [date.slice(8), date.endsWith('-01') ? monthName.format(value) : weekday.format(value)]
}

export function useChronology(from: number, to: number, revision: number, targetDay: number) {
  const { chronology } = useStore()
  const sections = useSyncExternalStore(chronology.subscribe, chronology.getSnapshot)
  const first = Math.floor(from / chronologyBlockSize)
  const last = Math.floor(to / chronologyBlockSize)
  const target = Math.floor(targetDay / chronologyBlockSize)

  useEffect(() => {
    const blocks = Array.from({ length: last - first + 1 }, (_, index) => first + index)
    chronology.load([target, ...blocks.filter((block) => block !== target)], revision)
  }, [chronology, first, last, revision, sections, target])

  return useMemo(() => ({
    get(day: number) {
      const block = sections.get(Math.floor(day / chronologyBlockSize))
      if (!block || block instanceof Error) return block
      return {
        workouts: block.workouts.get(day) ?? [],
        measurements: block.measurements.get(day) ?? [],
        recovery: block.recovery.get(day),
        overrides: block.overrides.get(day) ?? [],
        complete: block.complete.has(day),
        insights: block.insights.get(day),
      }
    },
    retry: chronology.retry,
  }), [chronology, sections])
}

export type ChronologyDay = Exclude<ReturnType<ReturnType<typeof useChronology>['get']>, Error | undefined>

export function periodLabel(from: number, to: number, scale: ChronologyScale) {
  if (scale === 'month') return monthName.format(parseDate(dayString(from))) + ' ' + dayString(from).slice(0, 4)
  return formatDate(dayString(from), true) + ' – ' + formatDate(dayString(to), true)
}
