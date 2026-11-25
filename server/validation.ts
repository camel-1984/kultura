import { z } from 'zod'
import { metrics } from '../shared/model.js'
const id = z.uuid()
export const date = z.iso.date()
const day = date.nullable()
const name = z.string().trim().min(1).max(100)
const note = z.string().max(4000)
const weight = z.number().positive().max(1000)
const int = (min: number, max: number) => z.int().min(min).max(max)
const shortId = z.string().min(1).max(64)
export const profile = z.strictObject({
  name,
  birth: date,
  height: z.number().positive().max(300),
  zone: z
    .string()
    .max(100)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value })
        return true
      } catch {
        return false
      }
    }),
  sex: z.enum(['', 'female', 'male']),
  startedOn: day,
})
const record = z.strictObject({ id, name, weight, date: day })
const dates = { id, start: date, end: day }
const rangeOk = (p: { start: string; end: string | null }) => !p.end || p.end >= p.start
const stage = z
  .strictObject({
    ...dates,
    stage: z.enum(['gain', 'maintenance', 'cut']),
    weight,
    fat: z.number().min(1).max(100).nullable(),
    targetDate: day,
    kcal: int(1, 20000),
    protein: int(0, 2000),
    fatGrams: int(0, 2000),
    carbs: int(0, 4000),
  })
  .refine(rangeOk)
  .refine((p) => !p.targetDate || p.targetDate >= p.start)
const period = z
  .strictObject({ ...dates, programId: shortId, days: int(1, 7), minutes: int(1, 1440) })
  .refine(rangeOk)
const valueFields = Object.fromEntries(Object.keys(metrics).map((key) => [key, weight.optional()]))
const measure = z.strictObject({
  id,
  date,
  values: z
    .strictObject(valueFields)
    .refine((v) => Object.keys(v).length > 0 && (!('weight' in v) || Object.keys(v).length === 1)),
})
const workout = z.strictObject({ id, date, dayId: shortId, rating: int(1, 10).nullable(), note })
const habit = z.strictObject({ id, name, kind: z.enum(['habit', 'supplement']), archived: z.boolean() })
const recovery = z.strictObject({
  date,
  sleep: z.number().min(0).max(24).nullable(),
  walk: int(0, 1440).nullable(),
  note,
  checks: z
    .array(id)
    .max(1000)
    .refine((a) => a.length === new Set(a).size),
})
const plan = z.string().max(64000)
const version = z.strictObject({
  id,
  date,
  createdAt: z.iso.datetime({ offset: true }),
  programId: shortId,
  overview: plan,
  days: z.record(shortId, plan),
})
const created = z.iso.datetime({ offset: true })
const savedWorkout = workout.extend({ createdAt: created, versionId: id.nullable() })
const savedMeasure = measure.extend({ createdAt: created })
export const backup = z.strictObject({
  format: z.literal('kultura'),
  version: z.literal(1),
  data: z.strictObject({
    profile,
    records: z.array(record),
    stages: z.array(stage),
    periods: z.array(period),
    versions: z.array(version),
    habits: z.array(habit),
    recovery: z.array(recovery),
    measurements: z.array(savedMeasure),
    workouts: z.array(savedWorkout),
  }),
})
export const changes = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('onboard'), profile, weight, id }),
  z.object({ kind: z.literal('profile'), profile }),
  z.object({ kind: z.literal('record'), entry: record }),
  z.object({ kind: z.literal('stage'), entry: stage, close: z.boolean() }),
  z.object({ kind: z.literal('period'), entry: period, close: z.boolean() }),
  z.object({ kind: z.literal('workout'), entry: workout }),
  z.object({ kind: z.literal('measurement'), entry: measure }),
  z.object({ kind: z.literal('habit'), entry: habit }),
  z.object({ kind: z.literal('recovery'), entry: recovery }),
  z.object({ kind: z.literal('plan'), id, programId: shortId, key: shortId, text: plan }),
  z.object({
    kind: z.literal('delete'),
    table: z.enum(['records', 'stages', 'periods', 'workouts', 'measurements']),
    id,
  }),
  z.object({ kind: z.literal('recovery-delete'), date }),
  z.object({ kind: z.literal('restore'), backup }),
])
export const envelope = z.strictObject({ requestId: id, revision: z.int().nonnegative(), change: changes })
export const credentials = z.strictObject({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
})
export type Change = z.infer<typeof changes>
