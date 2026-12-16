import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { ACCESSORY_ROUTINE_ID, type RatingPoint, type WeightPoint } from '../shared/model.js'
import { assert, first, rows, type Connection } from './data.js'
import { date, envelope } from './validation.js'
import { state } from './read.js'
import { changeDiary } from './write.js'
export { chronologySlice } from './read.js'

export const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export const stateQuery = z.union([
  z.strictObject({}),
  z.strictObject({
    from: date, to: date, program: z.string().max(64).optional(), version: z.uuid().optional(),
    nutrition: z.literal('1').optional(), training: z.literal('1').optional(), chronology: z.literal('1').optional(), notes: z.literal('1').optional(),
  })
    .refine((range) => range.from <= range.to),
])
export const chronologyQuery = z.strictObject({ from: date, to: date }).refine(({ from, to }) =>
  from <= to && Date.parse(to) - Date.parse(from) <= 366 * 86_400_000)
export const weightQuery = z.strictObject({ to: date })
export const valuesQuery = z.strictObject({ on: date, exclude: z.uuid().optional() })

export function getState(cx: Connection, owner: string, range: z.infer<typeof stateQuery>) {
  return state(cx, owner, range.from ? {
    from: range.from, to: range.to, program: range.program, version: range.version, nutrition: range.nutrition === '1',
    training: range.training === '1', chronology: range.chronology === '1', notes: range.notes === '1',
  } : undefined)
}

export function weightHistory(cx: Connection, owner: string, { to }: z.infer<typeof weightQuery>) {
  return rows<WeightPoint>(cx, sql`
    SELECT CAST(date AS text) date,weight FROM (
      SELECT m.date,v.value AS weight,
        row_number() OVER(PARTITION BY m.date ORDER BY m."createdAt" DESC,m.id DESC) AS position
      FROM measurements m JOIN measurement_values v ON (v.owner,v.series)=(m.owner,m.id)
      WHERE m.owner=${owner} AND m.date<=${to} AND v.metric='weight'
    ) readings WHERE position=1 ORDER BY date`)
}

export function ratingHistory(cx: Connection, owner: string, { to }: z.infer<typeof weightQuery>) {
  return rows<RatingPoint>(cx, sql`
    SELECT id,CAST(date AS text) date,rating FROM workouts
    WHERE owner=${owner} AND date<=${to} AND rating IS NOT NULL AND "dayId"<>${ACCESSORY_ROUTINE_ID}
    ORDER BY date,"createdAt",id`)
}

export async function latestValues(cx: Connection, owner: string, { on, exclude }: z.infer<typeof valuesQuery>) {
  const found = await rows<{ metric: string; value: number }>(cx, sql`
    SELECT metric,value FROM (
      SELECT v.metric,v.value,
        row_number() OVER(PARTITION BY v.metric ORDER BY m.date DESC,m."createdAt" DESC,m.id DESC) AS position
      FROM measurements m JOIN measurement_values v ON (v.owner,v.series)=(m.owner,m.id)
      WHERE m.owner=${owner} AND m.date<=${on} AND v.metric<>'shoulders' ${exclude ? sql`AND m.id<>${exclude}` : sql``}
    ) readings WHERE position=1`)
  return Object.fromEntries(found.map((r) => [r.metric, r.value]))
}

export async function saveChange(cx: Connection, owner: string, body: z.infer<typeof envelope>, lock = sql``) {
  const account = await first<{ revision: number }>(cx, sql`SELECT revision FROM users WHERE id=${owner} ${lock}`)
  const fingerprint = digest(JSON.stringify(body.change))
  const receipt = await first(cx, sql`SELECT digest FROM receipts WHERE owner=${owner} AND id=${body.requestId}`)
  if (receipt) {
    assert(receipt.digest === fingerprint, 409, 'Этот запрос уже использован.')
    return { revision: account.revision }
  }
  assert(body.revision === account.revision, 409, 'Данные изменились. Проверьте изменения и сохраните ещё раз.')
  await changeDiary(cx, owner, body.change)
  await cx.execute(sql`INSERT INTO receipts VALUES(${owner},${body.requestId},${fingerprint})`)
  await cx.execute(sql`UPDATE users SET revision=revision+1 WHERE id=${owner}`)
  return { revision: account.revision + 1 }
}
