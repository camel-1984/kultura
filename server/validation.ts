import { z } from 'zod'
import { metrics, recordExercises } from '../shared/model.js'
import { parseTrainingRange } from '../shared/training-frequency.js'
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
})
const record = z.strictObject({ id, name: z.enum(recordExercises), weight, date: day, reps: int(1, 1000) })
const dates = { id, start: date, end: day }
const rangeOk = (p: { start: string; end: string | null }) => !p.end || p.end >= p.start
const stage = z
  .strictObject({
    ...dates,
    stage: z.enum(['gain', 'maintenance', 'cut']),
    weight,
    fat: z.number().min(1).max(100).nullable(),
    targetDate: date,
    weeklyRate: z.number().min(-20).max(20),
    kcal: int(1, 20000),
    protein: int(0, 2000),
    fatGrams: int(0, 2000),
    carbs: int(0, 4000),
  })
  .refine(rangeOk, { path: ['end'] })
  .refine((p) => p.targetDate >= p.start, { path: ['targetDate'] })
const trainingRange = (max: number) => z.union([z.string().max(24), int(1, max)]).transform((value, ctx) => {
  const range = parseTrainingRange(String(value), max)
  if (range) return range
  ctx.addIssue({ code: 'custom' })
  return z.NEVER
})
const period = z.strictObject({
  ...dates, programId: shortId, days: trainingRange(7), minutes: trainingRange(1440),
}).refine(rangeOk, { path: ['end'] })
const valueFields = Object.fromEntries(Object.keys(metrics).map((key) => [key, (key === 'weight' ? weight : weight.max(500)).optional()]))
const measure = z.strictObject({
  id,
  date,
  note: note.optional(),
  values: z
    .strictObject(valueFields)
    .refine((v) => Object.keys(v).length > 0 && (!('weight' in v) || Object.keys(v).length === 1)),
})
const workout = z.strictObject({ id, date, dayId: shortId, rating: int(1, 4).nullable(), note })
const habit = z.strictObject({
  id, name, kind: z.literal('supplement'), archived: z.boolean(), start: date, end: day,
  dose: z.number().nonnegative().max(1_000_000).nullable().default(null),
  unit: z.enum(['g', 'pcs']).default('g'),
  autoMark: z.boolean().default(false),
}).refine(rangeOk, { path: ['end'] }).refine((entry) => entry.unit !== 'pcs' || entry.dose === null || Number.isSafeInteger(entry.dose), { path: ['dose'] })
const recovery = z.strictObject({
  date,
  sleep: z.number().min(0).max(24).nullable(),
  steps: int(0, 200000).nullable().optional(),
  supplementMarks: z.array(z.strictObject({
    id, taken: z.boolean(),
    quantity: z.strictObject({ dose: z.number().nonnegative().max(1_000_000).nullable(), unit: z.enum(['g', 'pcs']) })
      .refine(({ dose, unit }) => unit !== 'pcs' || dose === null || Number.isSafeInteger(dose)).optional(),
  })).max(1000)
    .refine((marks) => marks.length === new Set(marks.map((mark) => mark.id)).size).optional(),
  note,
  checks: z
    .array(id)
    .max(1000)
    .refine((a) => a.length === new Set(a).size).optional(),
})
const plan = z.string().max(64000)
const programEdits = z.record(shortId, plan)
export const changes = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('onboard'), profile, weight, id }),
  z.object({ kind: z.literal('note-mark'), id: z.string().regex(/^(?:(?:workout|measurement):[a-f0-9-]{36}|recovery:\d{4}-\d{2}-\d{2})$/i), marked: z.boolean() }),
  z.object({ kind: z.literal('program-save'), id: z.uuid().or(z.enum(['ppl', 'full-body', 'upper-lower'])), name,
    days: z.array(z.strictObject({ id: shortId, name })).min(1).max(20)
      .refine((days) => days.length === new Set(days.map(({ id }) => id)).size, { path: ['days'] }),
  }),
  z.object({ kind: z.literal('program-hide'), id: shortId }),
  z.object({ kind: z.literal('record'), entry: record }),
  z.object({ kind: z.literal('stage'), entry: stage, close: z.boolean() }),
  z.object({ kind: z.literal('nutrition-day'), date, completed: z.boolean() }),
  z.object({ kind: z.literal('period'), entry: period, edits: programEdits.optional() }),
  z.object({ kind: z.literal('workout'), entry: workout }),
  z.object({ kind: z.literal('measurement'), entry: measure }),
  z.object({ kind: z.literal('habit'), entry: habit }),
  z.object({ kind: z.literal('recovery'), entry: recovery }),
  z.object({ kind: z.literal('supplement-take'), id, date, taken: z.boolean() }),
  z.object({ kind: z.literal('supplement-archive'), id }),
  z.object({ kind: z.literal('supplement-delete'), id }),
  z.object({ kind: z.literal('plan'), id, programId: shortId, key: shortId, text: plan }),
  z.object({ kind: z.literal('plan-approve'), programId: shortId, edits: programEdits }),
  z.object({ kind: z.literal('version-notes'), versionId: id, programId: shortId, notes: plan }),
  z.object({ kind: z.literal('version-restore'), versionId: id, programId: shortId }),
  z.object({ kind: z.literal('version-delete'), versionId: id, programId: shortId }),
  z.object({
    kind: z.literal('delete'),
    table: z.enum(['records', 'stages', 'periods', 'workouts', 'measurements']),
    id,
  }),
  z.object({ kind: z.literal('recovery-delete'), date }),
])
export const envelope = z.strictObject({ requestId: id, revision: z.int().nonnegative(), change: changes })
export const credentials = z.strictObject({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
})
export function validationFields(error: z.ZodError) {
  return [...new Set(error.issues.flatMap(({ path }) => {
    const field = path.at(-1)
    return typeof field === 'string' ? [field] : []
  }))]
}
export type Change = z.infer<typeof changes>
