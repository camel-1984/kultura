import { sql, type SQL } from 'drizzle-orm'
import { rows, first, type Connection } from './data.js'
import { dayNumber, dayString } from '../shared/calendar.js'
import { chronologyInsights, chronologyWindow } from './chronology.js'
import {
  supplementArchived,
  zonedDate,
  type ChronologySlice,
  type Diary,
  type Measurement,
  type Metric,
  type Program,
  type ProgramDay,
  type Stage,
  type State,
  type Version,
} from '../shared/model.js'

type StateRange = { from: string; to: string; program?: string; version?: string; nutrition?: boolean; chronology?: boolean }
type DailyRange = Pick<StateRange, 'from' | 'to'>
type StoredVersion = Omit<Version, 'days'> & { days: Version['days'] | string | null }

function ownerTable(cx: Connection, owner: string) {
  return <T>(name: string, fields: SQL, suffix = sql``, condition = sql`true`) =>
    rows<T>(cx, sql`SELECT ${fields} FROM ${sql.identifier(name)} t
      WHERE t.owner=${owner} AND ${condition} ${suffix}`)
}

async function dailyEntries(cx: Connection, owner: string, range: DailyRange, {
  carry = false,
  insightFrom = range.from,
}: { carry?: boolean; insightFrom?: string } = {}) {
  const table = ownerTable(cx, owner)
  const byTime = sql`ORDER BY t.date,t."createdAt",t.id`
  const timeRange = sql`t.date BETWEEN ${range.from} AND ${range.to}`
  const sampleRange = sql`t.date BETWEEN ${insightFrom} AND ${range.to}`
  const measurementRange = carry ? sql`(${timeRange} OR t.id IN (
    SELECT id FROM (
      SELECT m.id, row_number() OVER (PARTITION BY v.metric ORDER BY m.date DESC,m."createdAt" DESC,m.id DESC) AS position
      FROM measurements m JOIN measurement_values v ON (m.owner,m.id)=(v.owner,v.series)
      WHERE m.owner=${owner} AND m.date<${range.from}
    ) previous WHERE position=1
  ))` : sampleRange
  const [workouts, readings, recovery, checks, supplementOverrides] = await Promise.all([
    table<Diary['workouts'][number]>('workouts',
      sql`id,CAST(date AS text) date,"createdAt","dayId","versionId",rating,note`, byTime,
      carry ? sql`(${timeRange} OR t.id=(SELECT id FROM workouts WHERE owner=${owner} AND date<${range.from}
        ORDER BY date DESC,"createdAt" DESC,id DESC LIMIT 1))` : timeRange),
    rows<Omit<Diary['measurements'][number], 'values'> & { metric: Metric | null; value: number | null }>(
      cx, sql`SELECT t.id,CAST(t.date AS text) date,t."createdAt",t.note,v.metric,v.value
        FROM measurements t LEFT JOIN measurement_values v ON (v.owner,v.series)=(t.owner,t.id)
        WHERE t.owner=${owner} AND ${measurementRange} ${byTime}`),
    table<Omit<Diary['recovery'][number], 'checks'>>('recovery_entries',
      sql`CAST(date AS text) date,sleep,steps,note`, sql`ORDER BY t.date`, sampleRange),
    rows<{ date: string; habit: string }>(cx, sql`SELECT CAST(date AS text) date,habit FROM recovery_checks t
      WHERE owner=${owner} AND ${timeRange} ORDER BY habit`),
    table<{ date: string; habit: string; taken: number }>('recovery_supplement_overrides',
      sql`CAST(date AS text) date,habit,taken`, sql`ORDER BY t.date,t.habit`, timeRange),
  ])
  const measurements = new Map<string, Measurement>()
  for (const { id, date, createdAt, note, metric, value } of readings) {
    let entry = measurements.get(id)
    if (!entry) {
      entry = { id, date, createdAt, note, values: {} }
      measurements.set(id, entry)
    }
    if (metric !== null && value !== null) entry.values[metric] = value
  }
  const checksByDate = new Map(recovery.map((r) => [r.date, [] as string[]]))
  for (const { date, habit } of checks) checksByDate.get(date)?.push(habit)
  return {
    workouts,
    measurements: [...measurements.values()],
    recovery: recovery.map((r) => ({ ...r, checks: checksByDate.get(r.date)! })),
    supplementOverrides: supplementOverrides.map((entry) => ({ ...entry, taken: Boolean(entry.taken) })),
  }
}

function nutritionDays(cx: Connection, owner: string, range: SQL) {
  return rows<{ date: string }>(cx, sql`
    SELECT CAST(date AS text) date FROM nutrition_days
    WHERE owner=${owner} AND ${range} ORDER BY date`)
}

export async function chronologySlice(cx: Connection, owner: string, range: DailyRange): Promise<ChronologySlice> {
  const from = dayString(Math.max(dayNumber('0001-01-01'), dayNumber(range.from) - chronologyWindow + 1))
  const [entries, nutrition] = await Promise.all([
    dailyEntries(cx, owner, range, { insightFrom: from }),
    nutritionDays(cx, owner, sql`date BETWEEN ${range.from} AND ${range.to}`),
  ])
  const within = ({ date }: { date: string }) => date >= range.from
  return {
    ...entries,
    measurements: entries.measurements.filter(within),
    recovery: entries.recovery.filter(within),
    nutritionDays: nutrition.map(({ date }) => date),
    insights: chronologyInsights(entries, range.from, range.to),
  }
}

async function chronologyStart(cx: Connection, owner: string, today: string) {
  const row = await first<{ date: string | null }>(cx, sql`
    SELECT CAST(min(first_date) AS text) AS date FROM (
      SELECT min("diaryStartedOn") AS first_date FROM profiles WHERE owner=${owner}
      UNION ALL SELECT min(date) FROM workouts WHERE owner=${owner}
      UNION ALL SELECT min(date) FROM measurements WHERE owner=${owner}
      UNION ALL SELECT min(date) FROM recovery_entries WHERE owner=${owner}
      UNION ALL SELECT min(date) FROM recovery_supplement_overrides WHERE owner=${owner}
      UNION ALL SELECT min(date) FROM nutrition_days WHERE owner=${owner}
      UNION ALL SELECT min(start) FROM nutrition_stages WHERE owner=${owner}
      UNION ALL SELECT min(start) FROM program_periods WHERE owner=${owner}
      UNION ALL SELECT min(start) FROM recovery_habits WHERE owner=${owner} AND kind='supplement'
    ) dates WHERE first_date<=${today}`)
  return row?.date ?? today
}

async function readDiary(cx: Connection, owner: string, range: StateRange): Promise<Diary> {
  const table = ownerTable(cx, owner)
  const [profile, records, stages, periods, history, habits, entries] = await Promise.all([
    first<NonNullable<Diary['profile']>>(cx,
      sql`SELECT name,height,CAST(birth AS text) birth,sex,zone,CAST("diaryStartedOn" AS text) "diaryStartedOn" FROM profiles WHERE owner=${owner}`),
    table<Diary['records'][number]>('personal_records', sql`id,name,weight,CAST(date AS text) date,reps`, sql`ORDER BY t.name,t.id`),
    table<Diary['stages'][number]>('nutrition_stages',
      sql`id,stage,CAST(start AS text) start,CAST("end" AS text) "end",weight,fat,CAST("targetDate" AS text) "targetDate","weeklyRate",kcal,protein,"fatGrams",carbs`,
      sql`ORDER BY t.start DESC`),
    table<Diary['periods'][number]>('program_periods',
      sql`id,"programId",CAST(start AS text) start,CAST("end" AS text) "end",days,minutes`, sql`ORDER BY t.start DESC`),
    range.program ? rows<StoredVersion>(cx, sql`
      SELECT id,"programId",CAST(date AS text) date,"createdAt",
        CASE WHEN id=selected THEN days ELSE NULL END days
      FROM (
        SELECT v.*, coalesce(${range.version ?? null},first_value(id) OVER(ORDER BY "createdAt" DESC,id DESC)) selected
        FROM program_versions v WHERE owner=${owner} AND "programId"=${range.program} AND hidden=0
      ) history ORDER BY "createdAt" DESC,id DESC`) : [],
    table<Omit<Diary['habits'][number], 'archived'> & { archived: boolean | number }>(
      'recovery_habits', sql`id,name,kind,archived,CAST(start AS text) start,CAST("end" AS text) "end"`, sql`ORDER BY t.name,t.id`),
    dailyEntries(cx, owner, range, { carry: true }),
  ])
  return {
    profile: profile ?? null,
    records,
    stages,
    periods,
    versions: history.map((v) => ({ ...v, days: typeof v.days === 'string' ? JSON.parse(v.days) : (v.days ?? {}) })),
    habits: habits.map((h) => ({ ...h, archived: Boolean(h.archived) })),
    ...entries,
  }
}

export async function state(cx: Connection, owner: string, range?: StateRange): Promise<State> {
  const account = await first<{ revision: number; zone: string }>(cx,
    sql`SELECT u.revision,coalesce(p.zone,'UTC') zone FROM users u LEFT JOIN profiles p ON p.owner=u.id WHERE u.id=${owner}`)
  const today = zonedDate(account.zone)
  const month = today.slice(0, 7)
  const [diary, programs, days, options, weights, latest, nutrition, firstDay] = await Promise.all([
    readDiary(cx, owner, range ?? {
      from: month + '-01',
      to: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10),
    }),
    rows<Program>(cx, sql`SELECT * FROM program_templates ORDER BY CASE id WHEN 'ppl' THEN 1 WHEN 'full-body' THEN 2 ELSE 3 END`),
    rows<ProgramDay>(cx, sql`SELECT * FROM program_template_days ORDER BY "order",id`),
    rows<{ id: Stage }>(cx, sql`SELECT id FROM stage_types ORDER BY CASE id WHEN 'gain' THEN 1 WHEN 'maintenance' THEN 2 ELSE 3 END`),
    rows<{ id: string; first: number; last: number }>(cx, sql`
      SELECT id,max(CASE WHEN ascending=1 THEN value END) AS first,max(CASE WHEN descending=1 THEN value END) AS last
      FROM (
        SELECT s.id,v.value,
          row_number() OVER(PARTITION BY s.id ORDER BY m.date,m."createdAt",m.id) AS ascending,
          row_number() OVER(PARTITION BY s.id ORDER BY m.date DESC,m."createdAt" DESC,m.id DESC) AS descending
        FROM nutrition_stages s JOIN measurements m ON m.owner=s.owner AND m.date>=s.start AND (s."end" IS NULL OR m.date<=s."end")
        JOIN measurement_values v ON (v.owner,v.series)=(m.owner,m.id) AND v.metric='weight'
        WHERE s.owner=${owner}
      ) readings GROUP BY id HAVING count(*)>=2`),
    first<{ value: number }>(cx, sql`
      SELECT v.value FROM measurements m JOIN measurement_values v ON (v.owner,v.series)=(m.owner,m.id)
      WHERE m.owner=${owner} AND m.date<=${today} AND v.metric='weight'
      ORDER BY m.date DESC,m."createdAt" DESC,m.id DESC LIMIT 1`),
    range?.nutrition ? nutritionDays(cx, owner, sql`date<=${today}`) : [],
    range?.chronology ? chronologyStart(cx, owner, today) : undefined,
  ])
  return {
    ...diary,
    habits: diary.habits.map((habit) => habit.kind === 'supplement'
      ? { ...habit, archived: supplementArchived(habit, today) } : habit),
    revision: account.revision,
    latestWeight: latest?.value ?? null,
    today,
    programs,
    days,
    options: options.map((x) => x.id),
    stageWeights: Object.fromEntries(weights.map((w) => [w.id, { first: w.first, last: w.last }])),
    nutritionDays: nutrition.map(({ date }) => date),
    ...(firstDay ? { chronologyStart: firstDay } : {}),
  }
}
