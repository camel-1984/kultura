import { useCallback, useEffect, useMemo, useState } from 'react'
import { dayNumber } from '../shared/calendar'
import { includesDate } from './dates'
import { ACCESSORY_ROUTINE_ID, type TrainingStatisticsGroup } from './domain'
import { isDesktop, useDiary } from './store'

const palette = [0, 10, 7, 3, 4, 1, 2, 5, 6, 'extras-tint']
const baseSize = 7

type TrainingDay = Pick<TrainingStatisticsGroup, 'programId' | 'dayId'>

function paletteDay(clock: Intl.DateTimeFormat, now: Date) {
  const { year, month, day, hour } = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]))
  return dayNumber(year + '-' + month + '-' + day) - Number(Number(hour) < 16)
}

export function useTrainingColor(groups?: TrainingStatisticsGroup[] | null) {
  const { trainingActivity, periods, today, profile } = useDiary()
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
    const entries = groups ?? Object.values(trainingActivity).flat()
    const ids = [...new Set(entries.map(day => day.dayId))].sort()
    return new Map(ids.map((id, index) => [id, index]))
  }, [groups, trainingActivity])
  const size = Math.min(palette.length, Math.max(baseSize, positions.size))
  const offset = date % size
  return useCallback((day: TrainingDay) => {
    const position = positions.get(day.dayId) ?? 0
    const family = palette[(position + offset) % size]
    const color = 'var(--training-color-' + family + ')'
    const shade = Math.floor(position / size) % 3
    if (day.dayId === ACCESSORY_ROUTINE_ID) {
      return 'color-mix(in oklab, ' + color + ' 79%, var(--training-color-extras-tint))'
    }
    const intensity = (day.programId === activeProgram ? 100 : 76) - shade * 5
    return 'color-mix(in oklab, ' + color + ' ' + intensity + '%, var(--training-color-archive))'
  }, [activeProgram, offset, positions, size])
}
