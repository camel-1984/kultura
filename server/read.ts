import { sql, type SQL } from 'drizzle-orm'
import { rows, first, type Connection } from './db.js'
import {
  zonedDate,
  type Diary,
  type Program,
  type ProgramDay,
  type Stage,
  type State,
} from '../shared/model.js'

export async function readDiary(
  cx: Connection,
  owner: string,
  range?: { from: string; to: string; program?: string; version?: string },
): Promise<Diary> {
  const table = async <T>(
    name: string,
    suffix: SQL = sql``,
    condition: SQL = sql`true`,
    extra: SQL = sql`'{}'::jsonb`,
  ) =>
    (
      await rows<{ item: T }>(
        cx,
        sql`SELECT (to_jsonb(t)-'owner'-'programId') || ${extra} AS item FROM ${sql.identifier(name)} t
      WHERE t.owner=${owner} AND ${condition} ${suffix}`,
      )
    ).map((r) => r.item)
  const ordered = sql`ORDER BY t.date,t."createdAt",t.id`
  const timeRange = range ? sql`t.date BETWEEN ${range.from} AND ${range.to}` : sql`true`
  const programId = sql`jsonb_build_object('programId',t."programId")`
  const [profiles, records, stages, periods, versions, habits, workouts, measurements, recovery] =
    await Promise.all([
      table<NonNullable<Diary['profile']>>('profiles'),
      table<Diary['records'][number]>('personal_records', sql`ORDER BY t.name,t.id`),
      table<Diary['stages'][number]>('nutrition_stages', sql`ORDER BY t.start DESC`),
      table<Diary['periods'][number]>('program_periods', sql`ORDER BY t.start DESC`, undefined, programId),
      range
        ? range.program
          ? rows<Diary['versions'][number]>(
              cx,
              sql`SELECT id,"programId",to_char(date,'YYYY-MM-DD') date,"createdAt",
      CASE WHEN id=selected THEN overview ELSE '' END overview, CASE WHEN id=selected THEN days ELSE '{}'::jsonb END days
      FROM (SELECT v.*, coalesce(${range.version ?? null}::uuid,first_value(id) OVER(ORDER BY "createdAt" DESC,id DESC)) selected
      FROM program_versions v WHERE owner=${owner} AND "programId"=${range.program}) history ORDER BY "createdAt" DESC,id DESC`,
            )
          : []
        : table<Diary['versions'][number]>(
            'program_versions',
            sql`ORDER BY t."createdAt" DESC,t.id DESC`,
            undefined,
            programId,
          ),
      table<Diary['habits'][number]>('recovery_habits', sql`ORDER BY t.name,t.id`),
      table<Diary['workouts'][number]>(
        'workouts',
        ordered,
        range
          ? sql`(${timeRange} OR t.id=(SELECT id FROM workouts WHERE owner=${owner} AND date<${range.from} ORDER BY date DESC,"createdAt" DESC,id DESC LIMIT 1))`
          : timeRange,
      ),
      table<Diary['measurements'][number]>(
        'measurements',
        ordered,
        range
          ? sql`(${timeRange} OR t.id IN (SELECT DISTINCT ON(v.metric) m.id FROM measurements m JOIN measurement_values v ON (m.owner,m.id)=(v.owner,v.series) WHERE m.owner=${owner} AND m.date<${range.from} ORDER BY v.metric,m.date DESC,m."createdAt" DESC,m.id DESC))`
          : timeRange,
        sql`jsonb_build_object('values',(SELECT jsonb_object_agg(metric,value) FROM measurement_values WHERE owner=t.owner AND series=t.id))`,
      ),
      table<Diary['recovery'][number]>(
        'recovery_entries',
        sql`ORDER BY t.date`,
        timeRange,
        sql`jsonb_build_object('checks',ARRAY(SELECT habit FROM recovery_checks WHERE owner=t.owner AND date=t.date ORDER BY habit))`,
      ),
    ])
  return {
    profile: profiles[0] ?? null,
    records,
    stages,
    periods,
    versions,
    habits,
    workouts,
    measurements,
    recovery,
  }
}
export async function state(
  cx: Connection,
  owner: string,
  range?: { from: string; to: string; program?: string; version?: string },
): Promise<State> {
  const account = await first<{ username: string; revision: number; zone: string }>(
    cx,
    sql`SELECT u.username,u.revision,coalesce(p.zone,'UTC') zone FROM users u LEFT JOIN profiles p ON p.owner=u.id WHERE u.id=${owner}`,
  )
  const today = zonedDate(account.zone)
  const month = today.slice(0, 7)
  const diary = await readDiary(
    cx,
    owner,
    range ?? {
      from: month + '-01',
      to: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10),
    },
  )
  const programs = await rows<Program>(
    cx,
    sql`SELECT * FROM program_templates ORDER BY CASE id WHEN 'ppl' THEN 1 WHEN 'full-body' THEN 2 ELSE 3 END`,
  )
  const days = await rows<ProgramDay>(cx, sql`SELECT * FROM program_template_days ORDER BY "order",id`)
  const options = (
    await rows<{ id: Stage }>(
      cx,
      sql`SELECT id FROM stage_types ORDER BY CASE id WHEN 'gain' THEN 1 WHEN 'maintenance' THEN 2 ELSE 3 END`,
    )
  ).map((x) => x.id)
  const weights = await rows<{ id: string; first: number; last: number }>(
    cx,
    sql`SELECT s.id,(array_agg(v.value ORDER BY m.date,m."createdAt",m.id))[1] first,
    (array_agg(v.value ORDER BY m.date DESC,m."createdAt" DESC,m.id DESC))[1] last FROM nutrition_stages s JOIN measurements m ON m.owner=s.owner AND m.date>=s.start AND (s."end" IS NULL OR m.date<=s."end")
    JOIN measurement_values v ON (v.owner,v.series)=(m.owner,m.id) AND v.metric='weight' WHERE s.owner=${owner} GROUP BY s.id HAVING count(*)>=2`,
  )
  return {
    ...diary,
    revision: account.revision,
    username: account.username,
    today,
    programs,
    days,
    options,
    stageWeights: Object.fromEntries(weights.map((w) => [w.id, { first: w.first, last: w.last }])),
  }
}
