import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Appearance, AppearanceState } from '../shared/appearance.js'

type AppearanceClock = {
  now: () => number
  schedule: (callback: () => void, delay: number) => () => void
}

const systemClock: AppearanceClock = {
  now: Date.now,
  schedule(callback, delay) {
    const timer = setTimeout(callback, delay)
    return () => clearTimeout(timer)
  },
}

function boundary(now: number, hour: number, day = 0) {
  const date = new Date(now)
  date.setDate(date.getDate() + day)
  return date.setHours(hour, 0, 0, 0)
}

function latestBoundary(now: number): { time: number; style: Appearance } {
  const evening = boundary(now, 20)
  if (now >= evening) return { time: evening, style: 'alternative' }
  const morning = boundary(now, 9)
  if (now >= morning) return { time: morning, style: 'classic' }
  return { time: boundary(now, 20, -1), style: 'alternative' }
}

function nextBoundary(now: number) {
  const morning = boundary(now, 9)
  if (now < morning) return morning
  const evening = boundary(now, 20)
  return now < evening ? evening : boundary(now, 9, 1)
}

function readAppearance(path: string): Appearance {
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (value === 'alternative') return value
  } catch {}
  return 'classic'
}

export function createAppearance(userData: string, publish: (state: AppearanceState) => void, clock = systemClock) {
  const path = join(userData, 'appearance.json')
  const temp = path + '.tmp'
  let state: AppearanceState = { style: readAppearance(path), revision: 0 }
  let checkedThrough = clock.now()
  let cancel: (() => void) | undefined
  let pendingSave = false

  function save() {
    if (!pendingSave) return
    try {
      writeFileSync(temp, JSON.stringify(state.style) + '\n', { mode: 0o600 })
      renameSync(temp, path)
      pendingSave = false
    } catch (error) {
      console.error('Не удалось сохранить стиль оформления.', error)
    }
  }

  function apply(style: Appearance) {
    if (state.style === style) return
    state = { style, revision: state.revision + 1 }
    pendingSave = true
    publish(state)
    save()
  }

  function checkSchedule() {
    cancel?.()
    const now = clock.now()
    const last = latestBoundary(now)
    if (last.time > checkedThrough) apply(last.style)
    checkedThrough = now
    cancel = clock.schedule(checkSchedule, nextBoundary(now) - now)
  }

  checkSchedule()
  return {
    get state() { return state },
    checkSchedule,
    toggle() {
      checkSchedule()
      apply(state.style === 'classic' ? 'alternative' : 'classic')
    },
    close() {
      cancel?.()
      save()
    },
  }
}

export type { AppearanceClock }
