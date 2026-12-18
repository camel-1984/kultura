import { sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { assert, first, put, rows, type Connection } from './data.js'
import { exerciseNameLimit, hasLongExerciseName, normalizePlan } from '../shared/programText.js'
import type { Change } from './validation.js'
import { ACCESSORY_ROUTINE_ID, SHORT_NOTE_MAX_LENGTH, supplementCovers, zonedDate, type Habit, type SupplementDose, type Version } from '../shared/model.js'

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
  const programContinuesOn = (date: string) =>
    sql`("end" IS NULL OR "end">${date} OR ("end"=${date} AND NOT "endExclusive"))`
  async function noteTime(table: string, key: string, value: string, note?: string) {
    if (note === undefined) return undefined
    const previous = await first<{ note: string; noteCreatedAt: string | null }>(cx,
      sql`SELECT note,"noteCreatedAt" FROM ${sql.identifier(table)} WHERE owner=${owner} AND ${sql.identifier(key)}=${value}`)
    assert(note.length <= SHORT_NOTE_MAX_LENGTH || previous?.note === note, 400,
      `Максимум ${SHORT_NOTE_MAX_LENGTH} символов в короткой заметке.`, ['note'])
    if (!note.trim()) return null
    return previous?.note.trim() ? previous.noteCreatedAt : new Date().toISOString()
  }
  const templateDays = async (program: string) => {
    const days = await rows<{ id: string; plan: string }>(
      cx,
      sql`SELECT id,plan FROM program_template_days WHERE "programId"=${program} AND (hidden=0 OR id=${ACCESSORY_ROUTINE_ID})`,
    )
    assert(days.length, 400, 'Неизвестная программа.')
    await cx.execute(sql`INSERT INTO programs(owner,id,name) SELECT ${owner},id,name FROM program_templates WHERE id=${program}
      ON CONFLICT(owner,id) DO UPDATE SET name=excluded.name`)
    await cx.execute(sql`INSERT INTO program_days(owner,"programId",id,name)
      SELECT ${owner},"programId",id,name FROM program_template_days WHERE "programId"=${program}
      ON CONFLICT(owner,id) DO UPDATE SET name=excluded.name`)
    return Object.fromEntries(days.map((d) => [d.id, normalizePlan(d.plan)]))
  }
  const measure = async (entry: Extract<Change, { kind: 'measurement' }>['entry']) => {
    const { values, ...series } = entry
    const weight = values.weight !== undefined
    const duplicate = await first(cx, sql`
      SELECT m.id FROM measurements m WHERE m.owner=${owner} AND m.date=${entry.date} AND m.id<>${entry.id}
        AND EXISTS (SELECT 1 FROM measurement_values v WHERE (v.owner,v.series)=(m.owner,m.id)
          AND ${weight ? sql`v.metric='weight'` : sql`v.metric NOT IN ('weight','shoulders')`}) LIMIT 1
    `)
    assert(!duplicate, 409, weight ? 'Масса на эту дату уже записана.' : 'Обхваты на эту дату уже записаны.', ['date'])
    const noteCreatedAt = await noteTime('measurements', 'id', entry.id, entry.note)
    await save('measurements', noteCreatedAt === undefined ? series : { ...series, noteCreatedAt, ...(noteCreatedAt === null && !entry.note?.trim() ? { noteMarked: 0 } : {}) })
    await cx.execute(sql`DELETE FROM measurement_values WHERE owner=${owner} AND series=${entry.id} AND metric<>'shoulders'`)
    for (const [metric, value] of Object.entries(values))
      await save('measurement_values', { series: entry.id, metric, value }, ['owner', 'series', 'metric'])
  }
  async function activateVersion(programId: string, versionId: string, date: string, activatedAt: string) {
    await cx.execute(sql`INSERT INTO program_activations(owner,"programId",position,"versionId",date,"activatedAt")
      VALUES(${owner},${programId},(
        SELECT coalesce(max(position),0)+1 FROM program_activations WHERE owner=${owner} AND "programId"=${programId}
      ),${versionId},${date},${activatedAt})`)
  }
  async function saveVersion(v: Pick<Version, 'id' | 'programId' | 'date' | 'createdAt' | 'days' | 'notes'>) {
    await cx.execute(sql`INSERT INTO program_versions(owner,id,"programId",date,"createdAt",overview,days,number)
      VALUES(${owner},${v.id},${v.programId},${v.date},${v.createdAt},${v.notes},${JSON.stringify(v.days)},(
        SELECT coalesce(max(number),0)+1 FROM program_versions WHERE owner=${owner} AND "programId"=${v.programId}
      ))`)
    await activateVersion(v.programId, v.id, v.date, v.createdAt)
  }
  const recovery = async (e: Extract<Change, { kind: 'recovery' }>['entry']) => {
    const { checks, supplementMarks, ...entry } = e
    const noteCreatedAt = await noteTime('recovery_entries', 'date', entry.date, entry.note)
    await save('recovery_entries', { ...entry, noteCreatedAt, ...(!entry.note.trim() ? { noteMarked: 0 } : {}) }, ['owner', 'date'])
    if (supplementMarks) await saveSupplementMarks(entry.date, supplementMarks)
    if (!checks) return
    await cx.execute(sql`DELETE FROM recovery_checks WHERE owner=${owner} AND date=${entry.date}`)
    for (const habit of checks)
      await save('recovery_checks', { habit, date: entry.date }, ['owner', 'date', 'habit'])
  }
  async function saveStage(change: Extract<Change, { kind: 'stage' }>) {
    const e = change.entry
    checkDate(e.start, 'start')
    if (change.close) {
      const previousDay = new Date(e.start + 'T00:00:00Z')
      previousDay.setUTCDate(previousDay.getUTCDate() - 1)
      const end = previousDay.toISOString().slice(0, 10)
      await cx.execute(
        sql`UPDATE nutrition_stages SET "end"=${end} WHERE owner=${owner} AND id<>${e.id} AND "end" IS NULL AND start<${e.start}`,
      )
    }
    const overlaps = await first(
      cx,
      sql`SELECT id FROM nutrition_stages
      WHERE owner=${owner} AND id<>${e.id}
        AND ("end" IS NULL OR "end">=${e.start})
        AND (start<=${e.end ?? '9999-12-31'}) LIMIT 1`,
    )
    assert(!overlaps, 409, 'Период пересекается с другим. Проверьте даты или завершите предыдущий период.', ['start', 'end'])
    await save('nutrition_stages', e)
  }
  async function saveProgramPeriod(entry: Extract<Change, { kind: 'period' }>['entry']) {
    const { id, start, end } = entry
    checkDate(start, 'start')
    const previous = await first<{ start: string; end: string | null; endExclusive: boolean }>(cx,
      sql`SELECT CAST(start AS text) start,CAST("end" AS text) "end","endExclusive"
        FROM program_periods WHERE owner=${owner} AND id=${id}`)
    const nextStartsOnEnd = end && end > start && await first(cx, sql`
      SELECT id FROM program_periods WHERE owner=${owner} AND id<>${id}
        AND start=${end} AND ${programContinuesOn(end)} LIMIT 1
    `)
    const endExclusive = Boolean(nextStartsOnEnd || (previous?.endExclusive && previous.end === end))
    if (!endExclusive || end !== start) {
      if (previous?.start !== start) {
        await cx.execute(sql`
          UPDATE program_periods SET "end"=${start},"endExclusive"=true
          WHERE owner=${owner} AND id<>${id} AND start<=${start} AND ${programContinuesOn(start)}
        `)
      }
      const overlap = await first(cx, sql`
        SELECT id FROM program_periods WHERE owner=${owner} AND id<>${id}
          AND ${programContinuesOn(start)} AND ("end" IS NULL OR "end">start OR NOT "endExclusive")
          AND ${end === null ? sql`true` : endExclusive ? sql`start<${end}` : sql`start<=${end}`}
        LIMIT 1
      `)
      assert(!overlap, 409, 'Период пересекается с другой программой.', ['start', 'end'])
    }
    await save('program_periods', { ...entry, endExclusive })
  }
  const dayProgram = async (day: string) => {
    const d = await first<{ programId: string }>(
      cx,
      sql`SELECT "programId" FROM program_template_days WHERE id=${day}`,
    )
    assert(d, 400, 'Неизвестный день программы.')
    return d.programId
  }
  const profile = await first<{ zone: string; diaryStartedOn: string }>(cx, sql`SELECT zone,CAST("diaryStartedOn" AS text) "diaryStartedOn" FROM profiles WHERE owner=${owner}`)
  assert(profile || change.kind === 'onboard', 409, 'Сначала заполните профиль.')
  const today = zonedDate(profile?.zone ?? 'UTC')
  const registered = profile?.diaryStartedOn ?? today
  const checkDate = (value: string, field = 'date') =>
    assert(value >= registered, 400, 'Дата раньше регистрации.', [field])
  async function saveSupplementMarks(date: string, marks: { id: string; taken: boolean; quantity?: SupplementDose }[]) {
    if (!marks.length) return
    checkDate(date)
    assert(date <= today, 400, 'Этот день ещё не наступил.')
    const habits = await rows<Pick<Habit, 'id' | 'start' | 'end' | 'archived'>>(
      cx, sql`SELECT id,CAST(start AS text) start,CAST("end" AS text) "end",archived
        FROM recovery_habits WHERE owner=${owner} AND kind='supplement'`,
    )
    const active = new Set(habits.filter((habit) => supplementCovers(habit, date)).map((habit) => habit.id))
    for (const mark of marks) {
      assert(active.has(mark.id), 400, 'Добавка не действует на эту дату.')
      await save('recovery_supplement_overrides',
        { habit: mark.id, date, taken: Number(mark.taken), ...mark.quantity }, ['owner', 'date', 'habit'])
    }
  }
  switch (change.kind) {
    case 'onboard': {
      const p = change.profile
      const localToday = zonedDate(p.zone)
      assert(p.birth <= localToday, 400, 'Проверьте дату рождения.', ['birth'])
      assert(!profile, 409, 'Профиль уже заполнен.')
      await save('profiles', { ...p, diaryStartedOn: localToday }, ['owner'])
      await measure({ id: change.id, date: localToday, values: { weight: change.weight } })
      break
    }
    case 'note-mark': {
      const [type, key] = change.id.split(':')
      const table = { workout: 'workouts', measurement: 'measurements', recovery: 'recovery_entries' }[type]
      assert(table && key, 400, 'Заметка не найдена.')
      const column = type === 'recovery' ? 'date' : 'id'
      assert(type === 'recovery' ? /^\d{4}-\d{2}-\d{2}$/.test(key) : /^[a-f0-9-]{36}$/i.test(key),
        400, 'Заметка не найдена.')
      await cx.execute(sql`UPDATE ${sql.identifier(table)} SET "noteMarked"=${Number(change.marked)}
        WHERE owner=${owner} AND ${sql.identifier(column)}=${key} AND note<>''`)
      break
    }
    case 'program-save': {
      const { id, name, days } = change
      assert(id !== ACCESSORY_ROUTINE_ID && days.every((day) => day.id !== ACCESSORY_ROUTINE_ID), 400, 'Нельзя изменить Extras.')
      await put(cx, 'program_templates', { id, name, hidden: 0 }, ['id'])
      const keep = new Set(days.map((day) => day.id))
      const removed = (await rows<{ id: string }>(cx, sql`SELECT id FROM program_template_days WHERE "programId"=${id}`))
        .filter((day) => !keep.has(day.id))
      for (const [index, day] of days.entries()) {
        const previous = await first<{ programId: string }>(cx,
          sql`SELECT "programId" FROM program_template_days WHERE id=${day.id}
            UNION SELECT "programId" FROM program_days WHERE id=${day.id}`)
        assert(!previous || previous.programId === id, 400, 'День находится в другой программе.', ['days'])
        if (await first(cx, sql`SELECT id FROM program_template_days WHERE id=${day.id}`))
          await cx.execute(sql`UPDATE program_template_days SET name=${day.name},"order"=${index+1},hidden=0 WHERE id=${day.id}`)
        else await put(cx, 'program_template_days', {
          ...day, programId: id, order: index + 1, plan: '', hidden: 0,
        }, ['id'])
        await cx.execute(sql`UPDATE program_days SET name=${day.name} WHERE owner=${owner} AND id=${day.id}`)
      }
      await cx.execute(sql`UPDATE programs SET name=${name} WHERE owner=${owner} AND id=${id}`)
      if (removed.length) {
        const versions = await rows<{ id: string; days: Version['days'] | string }>(cx,
          sql`SELECT id,days FROM program_versions WHERE owner=${owner} AND "programId"=${id}`)
        for (const version of versions) {
          const plan = typeof version.days === 'string' ? JSON.parse(version.days) as Version['days'] : version.days
          for (const day of removed) delete plan[day.id]
          await cx.execute(sql`UPDATE program_versions SET days=${JSON.stringify(plan)} WHERE owner=${owner} AND id=${version.id}`)
        }
        for (const day of removed) {
          await cx.execute(sql`DELETE FROM program_template_days WHERE "programId"=${id} AND id=${day.id}`)
          await cx.execute(sql`DELETE FROM program_days WHERE owner=${owner} AND id=${day.id}
            AND NOT EXISTS (SELECT 1 FROM workouts WHERE owner=${owner} AND "dayId"=${day.id})`)
        }
      }
      break
    }
    case 'program-hide':
      assert(change.id !== ACCESSORY_ROUTINE_ID, 400, 'Нельзя удалить Extras.')
      await cx.execute(sql`UPDATE workouts SET "versionId"=NULL WHERE owner=${owner} AND "programId"=${change.id}`)
      await cx.execute(sql`DELETE FROM program_activations WHERE owner=${owner} AND "programId"=${change.id}`)
      await cx.execute(sql`DELETE FROM program_versions WHERE owner=${owner} AND "programId"=${change.id}`)
      await cx.execute(sql`DELETE FROM program_template_days WHERE "programId"=${change.id}`)
      await cx.execute(sql`DELETE FROM program_templates WHERE id=${change.id}`)
      await cx.execute(sql`DELETE FROM program_days WHERE owner=${owner} AND "programId"=${change.id}
        AND NOT EXISTS (SELECT 1 FROM workouts w WHERE w.owner=program_days.owner AND w."dayId"=program_days.id)`)
      await cx.execute(sql`DELETE FROM programs WHERE owner=${owner} AND id=${change.id}
        AND NOT EXISTS (SELECT 1 FROM program_days d WHERE d.owner=programs.owner AND d."programId"=programs.id)
        AND NOT EXISTS (SELECT 1 FROM program_periods p WHERE p.owner=programs.owner AND p."programId"=programs.id)`)
      break
    case 'record':
      if (change.entry.date) checkDate(change.entry.date)
      assert(!change.entry.date || change.entry.date <= today, 400, 'Дата в будущем.', ['date'])
      await save('personal_records', change.entry)
      break
    case 'nutrition-day':
      checkDate(change.date)
      assert(change.date <= today, 400, 'Этот день ещё не наступил.')
      if (change.completed) {
        await cx.execute(sql`INSERT INTO nutrition_days(owner,date) VALUES(${owner},${change.date})
          ON CONFLICT(owner,date) DO NOTHING`)
      } else {
        await cx.execute(sql`DELETE FROM nutrition_days WHERE owner=${owner} AND date=${change.date}`)
      }
      break
    case 'measurement':
      checkDate(change.entry.date)
      assert(change.entry.date <= today, 400, 'Дата в будущем.', ['date'])
      await measure(change.entry)
      break
    case 'habit': {
      const entry = change.entry
      checkDate(entry.start, 'start')
      const previous = await first<{ archived: boolean; end: string | null }>(
        cx,
        sql`SELECT archived, CAST("end" AS text) "end" FROM recovery_habits WHERE owner=${owner} AND id=${entry.id}`,
      )
      let end = entry.end
      if (entry.archived) end = previous?.archived ? (end ?? previous.end) : today
      assert(!end || end >= entry.start, 400, 'Дата окончания раньше даты начала.')
      await save('recovery_habits', { ...entry, end, autoMark: Number(entry.autoMark) })
      break
    }
    case 'supplement-take':
      await saveSupplementMarks(change.date, [change])
      break
    case 'supplement-archive': {
      const archived = await first(cx, sql`UPDATE recovery_habits SET archived=${true}, "end"=${today}
        WHERE owner=${owner} AND id=${change.id} AND kind='supplement' AND NOT archived
          AND (start IS NULL OR start<=${today}) AND ("end" IS NULL OR "end">${today})
        RETURNING id`)
      assert(archived, 400, 'Добавка не действует на эту дату.')
      break
    }
    case 'supplement-delete':
      await cx.execute(sql`DELETE FROM recovery_checks WHERE owner=${owner} AND habit=${change.id}
        AND EXISTS (SELECT 1 FROM recovery_habits WHERE owner=${owner} AND id=${change.id} AND kind='supplement')`)
      await cx.execute(sql`DELETE FROM recovery_habits WHERE owner=${owner} AND id=${change.id} AND kind='supplement'`)
      break
    case 'recovery':
      checkDate(change.entry.date)
      await recovery(change.entry)
      break
    case 'recovery-delete':
      await cx.execute(sql`DELETE FROM recovery_supplement_overrides WHERE owner=${owner} AND date=${change.date}`)
      await cx.execute(sql`DELETE FROM recovery_entries WHERE owner=${owner} AND date=${change.date}`)
      break
    case 'delete':
      await cx.execute(
        sql`DELETE FROM ${sql.identifier(collections[change.table])} WHERE owner=${owner} AND id=${change.id}`,
      )
      if (change.table === 'workouts' || change.table === 'periods') {
        await cx.execute(sql`DELETE FROM program_days WHERE owner=${owner}
          AND NOT EXISTS (SELECT 1 FROM program_template_days t WHERE t.id=program_days.id)
          AND NOT EXISTS (SELECT 1 FROM workouts w WHERE w.owner=program_days.owner AND w."dayId"=program_days.id)`)
        await cx.execute(sql`DELETE FROM programs WHERE owner=${owner}
          AND NOT EXISTS (SELECT 1 FROM program_templates t WHERE t.id=programs.id)
          AND NOT EXISTS (SELECT 1 FROM program_days d WHERE d.owner=programs.owner AND d."programId"=programs.id)
          AND NOT EXISTS (SELECT 1 FROM program_periods p WHERE p.owner=programs.owner AND p."programId"=programs.id)`)
      }
      break
    case 'version-delete':
      await cx.execute(sql`UPDATE workouts SET "versionId"=NULL
        WHERE owner=${owner} AND "programId"=${change.programId} AND "versionId"=${change.versionId}`)
      await cx.execute(sql`DELETE FROM program_activations
        WHERE owner=${owner} AND "programId"=${change.programId} AND "versionId"=${change.versionId}`)
      await cx.execute(sql`DELETE FROM program_versions
        WHERE owner=${owner} AND "programId"=${change.programId} AND id=${change.versionId}`)
      break
    case 'version-notes': {
      const version = await first(cx,
        sql`UPDATE program_versions SET overview=${change.notes}
          WHERE owner=${owner} AND "programId"=${change.programId} AND id=${change.versionId} AND hidden=0
          RETURNING id`)
      assert(version, 404, 'Версия не найдена.')
      break
    }
    case 'version-restore': {
      const version = await first(cx,
        sql`SELECT id FROM program_versions
          WHERE owner=${owner} AND "programId"=${change.programId} AND id=${change.versionId} AND hidden=0`)
      assert(version, 404, 'Версия не найдена.')
      await activateVersion(change.programId, change.versionId, today, new Date().toISOString())
      break
    }
    case 'plan':
    case 'plan-approve':
    case 'period': {
      const program = change.kind === 'period' ? change.entry.programId : change.programId
      assert(program !== ACCESSORY_ROUTINE_ID, 400, 'У Extras нет программы.')
      if (change.kind === 'period' && !await first(cx, sql`SELECT id FROM program_templates WHERE id=${program}`)) {
        assert(await first(cx, sql`SELECT id FROM program_periods WHERE owner=${owner} AND id=${change.entry.id} AND "programId"=${program}`),
          400, 'Программа удалена.')
        await saveProgramPeriod(change.entry)
        break
      }
      const base = await templateDays(program)
      const last = await first<{ days: Version['days'] | string; overview: string }>(cx,
        sql`SELECT v.days,v.overview FROM program_activations a
          JOIN program_versions v ON (v.owner,v."programId",v.id)=(a.owner,a."programId",a."versionId")
          WHERE a.owner=${owner} AND a."programId"=${program} AND v.hidden=0
          ORDER BY a.position DESC LIMIT 1`)
      const previous = typeof last?.days === 'string' ? JSON.parse(last.days) as Version['days'] : last?.days
      const days = { ...base, ...previous }
      const edits = change.kind === 'plan' ? { [change.key]: change.text } : change.edits ?? {}
      let changed = false
      for (const [day, draft] of Object.entries(edits)) {
        assert(Object.hasOwn(base, day), 400, 'Неизвестный день.')
        const text = normalizePlan(draft)
        const current = normalizePlan(days[day])
        if (current.trim() === text.trim()) continue
        assert(!hasLongExerciseName(text, current), 400,
          `Название упражнения должно быть не длиннее ${exerciseNameLimit} символов.`)
        days[day] = text
        changed = true
      }
      if (change.kind === 'period') await saveProgramPeriod(change.entry)
      if (changed || (change.kind === 'period' && !last)) {
        const date = change.kind === 'period' && !last && change.entry.start < today ? change.entry.start : today
        const same = (await rows<{ id: string; days: Version['days'] | string; overview: string }>(cx,
          sql`SELECT id,days,overview FROM program_versions WHERE owner=${owner} AND "programId"=${program} AND hidden=0 ORDER BY number DESC`))
          .find((v) => {
            const existing = typeof v.days === 'string' ? JSON.parse(v.days) as Version['days'] : v.days
            return v.overview === (last?.overview ?? '') && Object.keys(existing).length === Object.keys(days).length &&
              Object.entries(days).every(([id, plan]) => Object.hasOwn(existing, id) && normalizePlan(existing[id]).trim() === plan.trim())
          })
        if (same) await activateVersion(program, same.id, date, new Date().toISOString())
        else await saveVersion({
          id: change.kind === 'plan' ? change.id : randomUUID(),
          programId: program,
          date,
          createdAt: new Date().toISOString(),
          days,
          notes: last?.overview ?? '',
        })
      }
      break
    }
    case 'stage': {
      await saveStage(change)
      break
    }
    case 'workout': {
      const e = change.entry
      checkDate(e.date)
      assert(e.date <= today, 400, 'Дата в будущем.', ['date'])
      const old = await first<{ versionId: string | null; programId: string }>(cx,
        sql`SELECT "versionId","programId" FROM workouts WHERE owner=${owner} AND id=${e.id} AND "dayId"=${e.dayId} AND date=${e.date}`)
      const programId = old?.programId ?? await dayProgram(e.dayId)
      const accessory = programId === ACCESSORY_ROUTINE_ID
      if (accessory) assert(e.rating === null && !e.note, 400, 'Extras сохраняется как отметка.')
      else assert(e.rating !== null, 400, 'Поставьте оценку тренировки.')
      const duplicate = await first(cx, sql`
        SELECT id FROM workouts WHERE owner=${owner} AND date=${e.date} AND id<>${e.id}
          AND ("programId"=${ACCESSORY_ROUTINE_ID})=${accessory} LIMIT 1
      `)
      assert(!duplicate, 409, accessory
        ? 'Отметка Extras на эту дату уже есть.'
        : 'Основная тренировка на эту дату уже записана.', ['date'])
      const noteCreatedAt = await noteTime('workouts', 'id', e.id, e.note)
      if (!old && !accessory) {
        const period = await first<{ programId: string }>(
          cx,
          sql`SELECT "programId" FROM program_periods
          WHERE owner=${owner} AND start<=${e.date} AND ${programContinuesOn(e.date)}`,
        )
        assert(period, 400, 'На эту дату программа не выбрана.', ['date'])
        assert(period.programId === programId, 400, 'Выберите день программы, действующей на эту дату.', ['day'])
      }
      if (!old) await templateDays(programId)
      let version = old?.versionId ?? null
      if (!accessory && !old) {
        const activeVersion = await first<{ id: string }>(cx, sql`SELECT v.id FROM program_activations a
          JOIN program_versions v ON (v.owner,v."programId",v.id)=(a.owner,a."programId",a."versionId")
          WHERE a.owner=${owner} AND a."programId"=${programId} AND v.hidden=0 AND a.date<=${e.date}
          ORDER BY a.date DESC,a.position DESC LIMIT 1`)
        version = activeVersion?.id ?? null
      }
      await save('workouts', { ...e, programId, versionId: version, noteCreatedAt, ...(!e.note.trim() ? { noteMarked: 0 } : {}) })
      break
    }
  }
}
