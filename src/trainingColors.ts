import { useCallback, useEffect, useMemo, useState } from 'react'
import { dayNumber } from '../shared/calendar'
import { includesDate } from './dates'
import { ACCESSORY_ROUTINE_ID, type TrainingStatisticsGroup } from './domain'
import { isDesktop, useDiary } from './store'

const rainbow = [0, 4, 7, 6, 2, 1, 5, 3, 10]

type TrainingDay = Pick<TrainingStatisticsGroup, 'programId' | 'dayId'>

function colorHash(value: string) {
  let hash = 0x811c9dc5
  for (const character of value) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  }
  return hash >>> 0
}

function paletteDay(clock: Intl.DateTimeFormat, now: Date) {
  const { year, month, day, hour } = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]))
  return dayNumber(year + '-' + month + '-' + day) - Number(Number(hour) < 16)
}

export function useTrainingColor() {
  const { days, periods, today, profile } = useDiary()
  const clock = useMemo(() => new Intl.DateTimeFormat('en-GB', {
    timeZone: profile?.zone,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }), [profile?.zone])
  const [date, setDate] = useState(() => paletteDay(clock, new Date()))
  useEffect(() => {
    if (!isDesktop) return
    let timer: number
    function update() {
      window.clearTimeout(timer)
      const now = new Date()
      setDate(paletteDay(clock, now))
      timer = window.setTimeout(update, 60_000 - now.getTime() % 60_000)
    }
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [clock])
  const activeProgram = periods.find((period) => includesDate(period, today))?.programId
  const positions = useMemo(() => {
    const programsWithHistory = new Set(periods.map(({ programId }) => programId))
    const ids = days.filter(({ id, programId }) => id !== ACCESSORY_ROUTINE_ID && programsWithHistory.has(programId))
      .map(({ id }) => id).sort()
    return new Map([ACCESSORY_ROUTINE_ID, ...ids].map((id, index) => [id, index]))
  }, [days, periods])
  const cycle = Math.floor(date / rainbow.length)
  const offset = ((date % rainbow.length) * 4 + cycle % 3) % rainbow.length
  return useCallback((day: TrainingDay) => {
    const position = positions.get(day.dayId) ?? colorHash(day.dayId)
    const family = rainbow[(position + offset) % rainbow.length]
    const color = 'var(--training-color-' + family + ')'
    const shade = Math.floor(position / rainbow.length) % 3
    if (day.dayId === ACCESSORY_ROUTINE_ID) {
      return 'color-mix(in oklab, ' + color + ' 79%, var(--training-color-extras-tint))'
    }
    const intensity = (day.programId === activeProgram ? 100 : 76) - shade * 5
    return 'color-mix(in oklab, ' + color + ' ' + intensity + '%, var(--training-color-archive))'
  }, [activeProgram, offset, positions])
}
