import { dayNumber, dayString } from '../shared/calendar.js'
import { median } from '../shared/metrics.js'
import type { ChronologyInsights, Diary } from '../shared/model.js'

export const chronologyWindow = 30

export function chronologyInsights(
  entries: Pick<Diary, 'measurements' | 'recovery'>,
  from: string,
  to: string,
): Partial<Record<string, ChronologyInsights>> {
  const recovery = new Map(entries.recovery.map((entry) => [dayNumber(entry.date), entry]))
  const mass = new Map<number, number>()
  for (const entry of entries.measurements) {
    if (entry.values.weight !== undefined) mass.set(dayNumber(entry.date), entry.values.weight)
  }

  const insights: Partial<Record<string, ChronologyInsights>> = {}
  const end = dayNumber(to)
  for (let day = dayNumber(from); day <= end; day++) {
    const sleep: number[] = []
    const steps: number[] = []
    const earlierMass: number[] = []
    const recentMass: number[] = []
    for (let back = 0; back < chronologyWindow; back++) {
      const record = recovery.get(day - back)
      if (record?.sleep != null) sleep.push(record.sleep)
      if (record?.steps != null) steps.push(record.steps)
      const weight = mass.get(day - back)
      if (weight !== undefined) (back < chronologyWindow / 2 ? recentMass : earlierMass).push(weight)
    }

    const sleepMedian = sleep.length >= 3 ? median(sleep) : null
    const stepsMedian = steps.length >= 3 ? median(steps) : null
    const earlierMedian = earlierMass.length >= 3 ? median(earlierMass) : null
    const recentMedian = recentMass.length >= 3 ? median(recentMass) : null
    if (sleepMedian !== null || stepsMedian !== null || (earlierMedian !== null && recentMedian !== null)) {
      insights[dayString(day)] = {
        ...(sleepMedian !== null ? { sleepMedian } : {}),
        ...(stepsMedian !== null ? { stepsMedian } : {}),
        ...(earlierMedian !== null && recentMedian !== null
          ? { mass: { median: recentMedian, change: recentMedian - earlierMedian } } : {}),
      }
    }
  }
  return insights
}
