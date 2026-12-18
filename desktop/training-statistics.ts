import { sql } from 'drizzle-orm'
import { rows, type Connection } from '../server/data.js'
import type { TrainingStatisticsEntry, TrainingStatisticsGroup } from '../shared/model.js'

type Day = Omit<TrainingStatisticsGroup, 'entries'>

const trainingDay = sql`
  FROM workouts w
  JOIN programs p ON p.owner = w.owner AND p.id = w."programId"
  JOIN program_days d ON d.owner = w.owner AND d."programId" = w."programId" AND d.id = w."dayId"`

export async function readTrainingStatistics(cx: Connection, owner: string): Promise<TrainingStatisticsGroup[]> {
  const workouts = await rows<TrainingStatisticsEntry & Day>(cx, sql`
    SELECT w.id, w.date, w."programId", w."dayId", p.name program, d.name day
    ${trainingDay}
    WHERE w.owner = ${owner}
    ORDER BY w.date, w."createdAt", w.id`)
  const groups = new Map<string, TrainingStatisticsGroup>()
  for (const { id, date, programId, dayId, program, day } of workouts) {
    const key = JSON.stringify([programId, dayId])
    let group = groups.get(key)
    if (!group) {
      group = { programId, dayId, program, day, entries: [] }
      groups.set(key, group)
    }
    group.entries.push({ id, date })
  }
  return [...groups.values()].sort((left, right) =>
    right.entries.length - left.entries.length || left.day.localeCompare(right.day, 'ru') ||
    left.program.localeCompare(right.program, 'ru'))
}
