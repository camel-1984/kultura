import { sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { assert, first, put, rows, type Connection } from './data.js'
import type { Change } from './validation.js'
import { supplementCovers, zonedDate, type Habit, type Version } from '../shared/model.js'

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
  const measure = async (entry: Extract<Change, { kind: 'measurement' }>['entry']) => {
    const { values, ...series } = entry
    await save('measurements', series)
    await cx.execute(sql`DELETE FROM measurement_values WHERE owner=${owner} AND series=${entry.id}`)
    for (const [metric, value] of Object.entries(values))
      await save('measurement_values', { series: entry.id, metric, value }, ['owner', 'series', 'metric'])
  }
  const saveVersion = async (v: Version) =>
    cx.execute(sql`INSERT INTO program_versions(owner,id,"programId",date,"createdAt",overview,days)
    VALUES(${owner},${v.id},${v.programId},${v.date},${v.createdAt},'',${JSON.stringify(v.days)})`)
  const recovery = async (e: Extract<Change, { kind: 'recovery' }>['entry']) => {
    const { checks, ...entry } = e
    await save('recovery_entries', entry, ['owner', 'date'])
    if (!checks) return
    await cx.execute(sql`DELETE FROM recovery_checks WHERE owner=${owner} AND date=${entry.date}`)
    for (const habit of checks)
      await save('recovery_checks', { habit, date: entry.date }, ['owner', 'date', 'habit'])
  }
  async function savePeriod(change: Extract<Change, { kind: 'stage' | 'period' }>) {
    const table = change.kind === 'stage' ? 'nutrition_stages' : 'program_periods'
    const e = change.entry
    if (change.close) {
      const previousDay = new Date(e.start + 'T00:00:00Z')
      previousDay.setUTCDate(previousDay.getUTCDate() - 1)
      const end = previousDay.toISOString().slice(0, 10)
      await cx.execute(
        sql`UPDATE ${sql.identifier(table)} SET "end"=${end} WHERE owner=${owner} AND id<>${e.id} AND "end" IS NULL AND start<${e.start}`,
      )
    }
    const overlaps = await first(
      cx,
      sql`SELECT id FROM ${sql.identifier(table)}
      WHERE owner=${owner} AND id<>${e.id}
        AND ("end" IS NULL OR "end">=${e.start})
        AND (start<=${e.end ?? '9999-12-31'}) LIMIT 1`,
    )
    assert(!overlaps, 409, 'Период пересекается с другим. Проверьте даты или завершите предыдущий период.')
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
  assert(profile || change.kind === 'onboard', 409, 'Сначала заполните профиль.')
  const today = zonedDate(profile?.zone ?? 'UTC')
  switch (change.kind) {
    case 'onboard': {
      const p = change.profile
      const localToday = zonedDate(p.zone)
      assert(p.birth <= localToday, 400, 'Проверьте дату рождения.')
      assert(!profile, 409, 'Профиль уже заполнен.')
      await save('profiles', { ...p, diaryStartedOn: localToday }, ['owner'])
      await measure({ id: change.id, date: localToday, values: { weight: change.weight } })
      break
    }
    case 'record':
      await save('personal_records', change.entry)
      break
    case 'nutrition-day':
      assert(change.date <= today, 400, 'Этот день ещё не наступил.')
      if (change.completed) {
        await cx.execute(sql`INSERT INTO nutrition_days(owner,date) VALUES(${owner},${change.date})
          ON CONFLICT(owner,date) DO NOTHING`)
      } else {
        await cx.execute(sql`DELETE FROM nutrition_days WHERE owner=${owner} AND date=${change.date}`)
      }
      break
    case 'measurement':
      await measure(change.entry)
      break
    case 'habit': {
      const entry = change.entry
      const previous = await first<{ archived: boolean; end: string | null }>(
        cx,
        sql`SELECT archived, CAST("end" AS text) "end" FROM recovery_habits WHERE owner=${owner} AND id=${entry.id}`,
      )
      let end = entry.end
      if (entry.archived) end = previous?.archived ? (end ?? previous.end) : today
      assert(!end || end >= entry.start, 400, 'Дата окончания раньше даты начала.')
      await save('recovery_habits', { ...entry, end })
      break
    }
    case 'supplement-take': {
      const habit = await first<Habit>(
        cx,
        sql`SELECT CAST(start AS text) start,CAST("end" AS text) "end",archived FROM recovery_habits
          WHERE owner=${owner} AND id=${change.id} AND kind='supplement'`,
      )
      assert(habit && change.date <= today && supplementCovers(habit, change.date), 400, 'Добавка не действует на эту дату.')
      await save('recovery_supplement_overrides',
        { habit: change.id, date: change.date, taken: Number(change.taken) }, ['owner', 'date', 'habit'])
      break
    }
    case 'supplement-delete':
      await cx.execute(sql`DELETE FROM recovery_checks WHERE owner=${owner} AND habit=${change.id}
        AND EXISTS (SELECT 1 FROM recovery_habits WHERE owner=${owner} AND id=${change.id} AND kind='supplement')`)
      await cx.execute(sql`DELETE FROM recovery_habits WHERE owner=${owner} AND id=${change.id} AND kind='supplement'`)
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
    case 'version-delete':
      await cx.execute(sql`UPDATE program_versions SET hidden=1
        WHERE owner=${owner} AND "programId"=${change.programId} AND id=${change.versionId}`)
      break
    case 'version-restore': {
      const version = await first<{ days: Version['days'] | string }>(cx,
        sql`SELECT days FROM program_versions
          WHERE owner=${owner} AND "programId"=${change.programId} AND id=${change.versionId} AND hidden=0`)
      assert(version, 404, 'Версия не найдена.')
      const days = typeof version.days === 'string' ? JSON.parse(version.days) as Version['days'] : version.days
      await saveVersion({ id: change.id, programId: change.programId, date: today, createdAt: new Date().toISOString(), days })
      break
    }
    case 'plan':
    case 'period': {
      const program = change.kind === 'plan' ? change.programId : change.entry.programId
      const base = await templateDays(program)
      const last = await first<{ days: Version['days'] | string }>(cx,
        sql`SELECT days FROM program_versions WHERE owner=${owner} AND "programId"=${program} AND hidden=0
          ORDER BY "createdAt" DESC,id DESC LIMIT 1`)
      if (change.kind === 'plan') {
        assert(Object.hasOwn(base, change.key), 400, 'Неизвестный день.')
        const previous = typeof last?.days === 'string' ? JSON.parse(last.days) as Version['days'] : last?.days
        const days = { ...base, ...previous }
        if (days[change.key].trim() === change.text.trim()) break
        days[change.key] = change.text
        await saveVersion({ id: change.id, programId: program, date: today, createdAt: new Date().toISOString(), days })
        break
      }
      if (!last)
        await saveVersion({
          id: randomUUID(),
          programId: program,
          date: change.entry.start < today ? change.entry.start : today,
          createdAt: new Date().toISOString(),
          days: base,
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
      const old = await first<{ versionId: string | null }>(
        cx,
        sql`SELECT "versionId" FROM workouts WHERE owner=${owner} AND id=${e.id} AND "dayId"=${e.dayId} AND date=${e.date}`,
      )
      if (!old) {
        const period = await first<{ programId: string }>(
          cx,
          sql`SELECT "programId" FROM program_periods
          WHERE owner=${owner} AND start<=${e.date} AND ("end" IS NULL OR "end">=${e.date})`,
        )
        assert(period, 400, 'На эту дату программа не выбрана.')
        assert(period.programId === programId, 400, 'Выберите день программы, действующей на эту дату.')
      }
      await templateDays(programId)
      const version = old
        ? old.versionId
        : ((
            await first(
              cx,
              sql`SELECT id FROM program_versions WHERE owner=${owner} AND "programId"=${programId} AND hidden=0 AND date<=${e.date} ORDER BY date DESC,"createdAt" DESC,id DESC LIMIT 1`,
            )
          )?.id ?? null)
      await save('workouts', { ...e, programId, versionId: version })
      break
    }
  }
}
