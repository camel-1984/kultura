import { sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { assert, first, put, rows, type Connection } from './db.js'
import type { Change } from './validation.js'
import { zonedDate, type Version } from '../shared/model.js'

const collections = {
  records: 'personal_records',
  stages: 'nutrition_stages',
  periods: 'program_periods',
  measurements: 'measurements',
  workouts: 'workouts',
}
export async function changeDiary(cx: Connection, owner: string, change: Change) {
  const save = (table: string, obj: Record<string, unknown>, keys?: string[]) =>
    put(cx, table, { owner, ...obj }, keys)
  const templateDays = async (program: string) => {
    const days = await rows<{ id: string; plan: string }>(
      cx,
      sql`SELECT id,plan FROM program_template_days WHERE "programId"=${program}`,
    )
    assert(days.length, 400, 'Неизвестная программа.')
    await save('programs', { id: program })
    await cx.execute(
      sql`INSERT INTO program_days SELECT ${owner}, "programId",id FROM program_template_days WHERE "programId"=${program} ON CONFLICT DO NOTHING`,
    )
    return Object.fromEntries(days.map((d) => [d.id, d.plan]))
  }
  const measure = async (entry: Extract<Change, { kind: 'measurement' }>['entry'], createdAt?: string) => {
    const { values, ...series } = entry
    await save('measurements', { ...series, ...(createdAt ? { createdAt } : {}) })
    await cx.execute(sql`DELETE FROM measurement_values WHERE owner=${owner} AND series=${entry.id}`)
    for (const [metric, value] of Object.entries(values))
      await save('measurement_values', { series: entry.id, metric, value }, ['owner', 'series', 'metric'])
  }
  const saveVersion = async (v: Version) =>
    cx.execute(sql`INSERT INTO program_versions(owner,id,"programId",date,"createdAt",overview,days)
    VALUES(${owner},${v.id},${v.programId},${v.date},${v.createdAt},${v.overview},${JSON.stringify(v.days)}::jsonb)`)
  const recovery = async (e: Extract<Change, { kind: 'recovery' }>['entry']) => {
    const { checks, ...entry } = e
    await save('recovery_entries', entry, ['owner', 'date'])
    await cx.execute(sql`DELETE FROM recovery_checks WHERE owner=${owner} AND date=${entry.date}`)
    for (const habit of checks)
      await save('recovery_checks', { habit, date: entry.date }, ['owner', 'date', 'habit'])
  }
  async function savePeriod(change: Extract<Change, { kind: 'stage' | 'period' }>) {
    const table = change.kind === 'stage' ? 'nutrition_stages' : 'program_periods'
    const e = change.entry
    if (change.close)
      await cx.execute(
        sql`UPDATE ${sql.identifier(table)} SET "end"=${e.start}::date-1 WHERE owner=${owner} AND id<>${e.id} AND "end" IS NULL AND start<${e.start}`,
      )
    await save(table, e)
  }
  const dayProgram = async (day: string) => {
    const d = await first<{ programId: string }>(
      cx,
      sql`SELECT "programId" FROM program_template_days WHERE id=${day}`,
    )
    assert(d, 400, 'Неизвестный день программы.')
    return d.programId
  }
  const profile = await first<{ zone: string }>(cx, sql`SELECT zone FROM profiles WHERE owner=${owner}`)
  assert(profile || change.kind === 'onboard' || change.kind === 'restore', 409, 'Сначала заполните профиль.')
  const today = zonedDate(profile?.zone ?? 'UTC')
  switch (change.kind) {
    case 'onboard':
    case 'profile': {
      const p = change.profile
      const localToday = zonedDate(p.zone)
      assert(
        p.birth <= localToday && (!p.startedOn || p.startedOn <= localToday),
        400,
        'Проверьте даты профиля.',
      )
      if (change.kind === 'onboard') assert(!profile, 409, 'Профиль уже заполнен.')
      await save('profiles', p, ['owner'])
      if (change.kind === 'onboard')
        await measure({ id: change.id, date: localToday, values: { weight: change.weight } })
      break
    }
    case 'record':
      await save('personal_records', change.entry)
      break
    case 'measurement':
      await measure(change.entry)
      break
    case 'habit':
      await save('recovery_habits', change.entry)
      break
    case 'recovery':
      await recovery(change.entry)
      break
    case 'recovery-delete':
      await cx.execute(sql`DELETE FROM recovery_entries WHERE owner=${owner} AND date=${change.date}`)
      break
    case 'delete':
      await cx.execute(
        sql`DELETE FROM ${sql.identifier(collections[change.table])} WHERE owner=${owner} AND id=${change.id}`,
      )
      break
    case 'plan':
    case 'period': {
      const program = change.kind === 'plan' ? change.programId : change.entry.programId
      const base = await templateDays(program)
      const last = await first<Version>(
        cx,
        sql`SELECT * FROM program_versions WHERE owner=${owner} AND "programId"=${program} ORDER BY "createdAt" DESC,id DESC LIMIT 1`,
      )
      if (change.kind === 'plan') {
        assert(change.key === 'overview' || Object.hasOwn(base, change.key), 400, 'Неизвестный день.')
        const days = { ...(last?.days ?? base) }
        if (change.key !== 'overview') days[change.key] = change.text
        await saveVersion({
          id: change.id,
          programId: program,
          date: today,
          createdAt: new Date().toISOString(),
          days,
          overview: change.key === 'overview' ? change.text : (last?.overview ?? ''),
        })
        break
      }
      if (!last)
        await saveVersion({
          id: randomUUID(),
          programId: program,
          date: change.entry.start < today ? change.entry.start : today,
          createdAt: new Date().toISOString(),
          days: base,
          overview: '',
        })
      await savePeriod(change)
      break
    }
    case 'stage': {
      await savePeriod(change)
      break
    }
    case 'workout': {
      const e = change.entry
      const programId = await dayProgram(e.dayId)
      await templateDays(programId)
      const old = await first<{ versionId: string | null }>(
        cx,
        sql`SELECT "versionId" FROM workouts WHERE owner=${owner} AND id=${e.id} AND "dayId"=${e.dayId} AND date=${e.date}`,
      )
      const version = old
        ? old.versionId
        : ((
            await first(
              cx,
              sql`SELECT id FROM program_versions WHERE owner=${owner} AND "programId"=${programId} AND date<=${e.date} ORDER BY date DESC,"createdAt" DESC,id DESC LIMIT 1`,
            )
          )?.id ?? null)
      await save('workouts', { ...e, programId, versionId: version })
      break
    }
    case 'restore': {
      const d = change.backup.data
      for (const table of [
        'workouts',
        'program_periods',
        'program_versions',
        'program_days',
        'programs',
        'nutrition_stages',
        'measurements',
        'recovery_entries',
        'recovery_habits',
        'personal_records',
        'profiles',
      ])
        await cx.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE owner=${owner}`)
      assert(d.profile.birth <= zonedDate(d.profile.zone), 400, 'Проверьте дату рождения в копии.')
      await save('profiles', d.profile, ['owner'])
      for (const [name, list] of Object.entries(d))
        if (Array.isArray(list)) {
          const ids = list.map((e) => ('id' in e ? e.id : e.date))
          assert(new Set(ids).size === ids.length, 400, 'В копии повторяются записи раздела ' + name + '.')
        }
      for (const e of d.records) await save('personal_records', e)
      for (const e of d.stages) await save('nutrition_stages', e)
      for (const e of d.versions) {
        const base = await templateDays(e.programId)
        assert(
          Object.keys(base).length === Object.keys(e.days).length &&
            Object.keys(base).every((k) => Object.hasOwn(e.days, k)),
          400,
          'В копии неверные дни версии.',
        )
        await saveVersion(e)
      }
      for (const e of d.periods) {
        await templateDays(e.programId)
        await save('program_periods', e)
      }
      for (const e of d.workouts) {
        const programId = await dayProgram(e.dayId)
        await templateDays(programId)
        await save('workouts', { ...e, programId })
      }
      for (const e of d.measurements) await measure(e, e.createdAt)
      for (const e of d.habits) await save('recovery_habits', e)
      for (const e of d.recovery) await recovery(e)
      break
    }
  }
}
