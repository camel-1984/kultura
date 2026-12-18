import { dayNumber, dayString } from '../shared/calendar'
import type { ChronologySlice } from './domain'

export const chronologyBlockSize = 180

function byDay<T extends { date: string }>(values: T[]) {
  const days = new Map<number, T[]>()
  for (const entry of values) {
    const day = dayNumber(entry.date)
    const entries = days.get(day)
    if (entries) entries.push(entry)
    else days.set(day, [entry])
  }
  return days
}

function indexSlice(slice: ChronologySlice) {
  return {
    workouts: byDay(slice.workouts),
    measurements: byDay(slice.measurements),
    recovery: new Map(slice.recovery.map((item) => [dayNumber(item.date), item])),
    overrides: byDay(slice.supplementOverrides),
    complete: new Set(slice.nutritionDays.map(dayNumber)),
    insights: new Map(Object.entries(slice.insights).map(([date, item]) => [dayNumber(date), item])),
  }
}

type Block = ReturnType<typeof indexSlice> | Error

export function createChronologyCache(read: (from: string, to: string) => Promise<ChronologySlice>) {
  let revision: number | null = null
  let blocks = new Map<number, Block>()
  const fresh = new Set<number>()
  const pending = new Map<number, Promise<ChronologySlice>>()
  const listeners = new Set<() => void>()
  const publish = (next: Map<number, Block>) => {
    blocks = next
    listeners.forEach((listener) => listener())
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => blocks,
    reset(nextRevision: number | null) {
      revision = nextRevision
      pending.clear()
      fresh.clear()
      if (nextRevision === null && blocks.size) publish(new Map())
    },
    load(order: number[], expectedRevision: number) {
      if (revision !== expectedRevision) return
      for (const block of order.slice(0, 18)) {
        if ((blocks.has(block) && fresh.has(block)) || pending.has(block)) continue
        const from = dayString(block * chronologyBlockSize)
        const to = dayString((block + 1) * chronologyBlockSize - 1)
        const request = read(from, to)
        pending.set(block, request)
        const store = (entry: Block) => {
          if (pending.get(block) !== request) return
          pending.delete(block)
          fresh.add(block)
          if (entry instanceof Error && blocks.has(block) && !(blocks.get(block) instanceof Error)) return
          const next = new Map(blocks)
          next.delete(block)
          next.set(block, entry)
          if (next.size > 18) {
            const oldest = next.keys().next().value!
            next.delete(oldest)
            fresh.delete(oldest)
          }
          publish(next)
        }
        void request.then(indexSlice).then(store, store)
      }
    },
    retry() {
      publish(new Map([...blocks].filter(([, value]) => !(value instanceof Error))))
    },
  }
}
