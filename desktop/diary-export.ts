import { sql } from 'drizzle-orm'
import { assert, first, programContinuesOn, rows, type Connection } from '../server/data.js'
import { ACCESSORY_ROUTINE_ID, displaySupplementDose, includesDate, metrics, stageLabels, supplementCovers, supplementUnitLabels,
  zonedDate, type Habit, type NutritionStage, type PersonalRecord, type PrivateNote, type Profile, type ProgramDay,
  type ProgramPeriod, type SupplementDose, type Values } from '../shared/model.js'
import { normalizePlan } from '../shared/programText.js'
import { markdownCell, markdownNoteDate, markdownSection as section, markdownTable as table, markdownText } from '../shared/markdownExport.js'

type Photo = { date?: string; addedAt: number }
type PhotoExport = { entries: Photo[]; unavailable: number }
type PhotoLibraries = { bludo: PhotoExport; pose: PhotoExport }
type Range = { from: string; to: string; fullHistory: boolean }
type MarkedNote = { date: string; note: string; noteCreatedAt: string | null; noteMarked: number }
type Reading = MarkedNote & { values: string }
type Training = MarkedNote & { programId: string; dayId: string; program: string; day: string; versionId: string | null; rating: number | null }
type Recovery = MarkedNote & { sleep: number | null; steps: number | null }
type Period = ProgramPeriod & { name: string }
type Version = { id: string; programId: string; number: number; date: string; activeOn: string; overview: string; days: string }
type Mark = { date: string; habit: string; taken: number; dose: number | null; unit: Habit['unit'] | null }

export async function exportBounds(cx: Connection, owner: string, photos: PhotoLibraries) {
  const profile = await first<Profile>(cx, sql`SELECT * FROM profiles WHERE owner=${owner}`)
  assert(profile, 409, 'Сначала заполните профиль.')
  const today = zonedDate(profile.zone)
  const dates = await first<{ first: string | null; last: string | null }>(cx, sql`
    SELECT min(date) first, max(date) last FROM (
      SELECT "diaryStartedOn" date FROM profiles WHERE owner=${owner}
      UNION ALL SELECT date FROM personal_records WHERE owner=${owner}
      UNION ALL SELECT v.date FROM program_versions v JOIN program_templates p ON p.id=v."programId"
        WHERE v.owner=${owner} AND v.hidden=0 AND p.hidden=0
      UNION ALL SELECT a.date FROM program_activations a JOIN program_versions v ON v.owner=a.owner AND v.id=a."versionId"
        JOIN program_templates p ON p.id=v."programId" WHERE a.owner=${owner} AND v.hidden=0 AND p.hidden=0
      UNION ALL SELECT start FROM program_periods WHERE owner=${owner}
      UNION ALL SELECT start FROM nutrition_stages WHERE owner=${owner}
      UNION ALL SELECT date FROM workouts WHERE owner=${owner}
      UNION ALL SELECT date FROM measurements m WHERE owner=${owner}
        AND EXISTS (SELECT 1 FROM measurement_values v WHERE v.owner=m.owner AND v.series=m.id AND v.metric<>'shoulders')
      UNION ALL SELECT date FROM recovery_entries WHERE owner=${owner}
      UNION ALL SELECT start FROM recovery_habits WHERE owner=${owner} AND kind='supplement'
      UNION ALL SELECT date FROM recovery_checks WHERE owner=${owner}
      UNION ALL SELECT date FROM recovery_supplement_overrides WHERE owner=${owner}
      UNION ALL SELECT date FROM nutrition_days WHERE owner=${owner}
      UNION ALL SELECT date FROM private_notes WHERE owner=${owner}
    )`)
  let from = dates.first && dates.first < today ? dates.first : today
  let to = dates.last && dates.last > today ? dates.last : today
  for (const library of [photos.bludo, photos.pose]) {
    for (const photo of library.entries) {
      const date = photo.date ?? zonedDate(profile.zone, new Date(photo.addedAt))
      if (date < from) from = date
      if (date > to) to = date
    }
  }
  return { from, to, zone: profile.zone }
}

function doseText(dose: SupplementDose | null) {
  if (!dose) return null
  const displayed = displaySupplementDose(dose)
  return displayed.dose === null ? null : `${markdownCell(displayed.dose)} ${supplementUnitLabels[displayed.unit]}`
}

function planRows(days: Pick<ProgramDay, 'id' | 'name'>[], plan: Record<string, string>) {
  return days.filter(day => Object.hasOwn(plan, day.id))
    .map(day => ({ name: day.name, text: normalizePlan(plan[day.id]).trim() }))
}

function planContent(plan: ReturnType<typeof planRows>) {
  return plan.map(({ name, text }) => section(markdownCell(name), [markdownText(text) || 'План не заполнен.'], 4))
}

function noteContent(notes: PrivateNote[], zone: string) {
  return notes.map((note) => section(markdownNoteDate(note.date, note.createdAt, zone), [markdownText(note.note)], 4))
}

export async function exportDiary(cx: Connection, owner: string, { from, to, fullHistory }: Range,
  notes: PrivateNote[], photos: PhotoLibraries, zone: string) {
  const today = zonedDate(zone)
  const on = to < today ? to : today
  const [periods, workouts] = await Promise.all([
    rows<Period>(cx, sql`SELECT t.*, p.name FROM program_periods t JOIN programs p ON p.owner=t.owner AND p.id=t."programId"
      WHERE t.owner=${owner} AND t.start<=${to}
      AND ${programContinuesOn(from)} ORDER BY t.start,t.id`),
    rows<Training>(cx, sql`SELECT w.date,w."programId",w."dayId",p.name program,d.name day,w."versionId",w.rating,w.note,w."noteCreatedAt",w."noteMarked"
      FROM workouts w JOIN programs p ON p.owner=w.owner AND p.id=w."programId"
      JOIN program_days d ON d.owner=w.owner AND d.id=w."dayId"
      WHERE w.owner=${owner} AND w.date BETWEEN ${from} AND ${to} ORDER BY w.date,w."createdAt",w.id`),
  ])
  const programIds = new Set(periods.map(period => period.programId))
  for (const workout of workouts) programIds.add(workout.programId)
  programIds.delete(ACCESSORY_ROUTINE_ID)
  const relevantPrograms = sql`SELECT value FROM json_each(${JSON.stringify([...programIds])})`
  const [profile, records, programs, days, versions, measures, stages, nutrition,
    recovery, habits, checks, overrides] = await Promise.all([
    first<Profile>(cx, sql`SELECT * FROM profiles WHERE owner=${owner}`),
    rows<PersonalRecord>(cx, sql`SELECT id,name,weight,date,reps FROM personal_records
      WHERE owner=${owner} AND (date BETWEEN ${from} AND ${to} OR (${fullHistory} AND date IS NULL)) ORDER BY date,name,id`),
    rows<{ id: string; name: string }>(cx, sql`SELECT id,name FROM program_templates
      WHERE hidden=0 AND id IN (${relevantPrograms}) ORDER BY name,id`),
    rows<Pick<ProgramDay, 'id' | 'programId' | 'name'>>(cx, sql`SELECT id,"programId",name FROM program_template_days
      WHERE "programId" IN (${relevantPrograms}) ORDER BY "order",id`),
    rows<Version>(cx, sql`
      WITH activation AS (
        SELECT "versionId",date,position,row_number() OVER(PARTITION BY "programId","versionId" ORDER BY position DESC) rank
        FROM program_activations WHERE owner=${owner} AND date<=${on} AND "programId" IN (${relevantPrograms})
      )
      SELECT v.id,v."programId",v.number,v.date,a.date "activeOn",v.overview,v.days
      FROM activation a JOIN program_versions v ON v.owner=${owner} AND v.id=a."versionId"
      JOIN program_templates p ON p.id=v."programId"
      WHERE a.rank=1 AND v.hidden=0 AND p.hidden=0 ORDER BY v."programId",a.position DESC`),
    rows<Reading>(cx, sql`SELECT m.date,m.note,m."noteCreatedAt",m."noteMarked",
      (SELECT json_group_object(v.metric,v.value) FROM measurement_values v WHERE v.owner=m.owner AND v.series=m.id AND v.metric<>'shoulders') "values"
      FROM measurements m WHERE m.owner=${owner} AND m.date BETWEEN ${from} AND ${to}
        AND EXISTS (SELECT 1 FROM measurement_values v WHERE v.owner=m.owner AND v.series=m.id AND v.metric<>'shoulders')
      ORDER BY m.date,m."createdAt",m.id`),
    rows<NutritionStage>(cx, sql`SELECT * FROM nutrition_stages WHERE owner=${owner} AND start<=${to}
      AND ("end" IS NULL OR "end">=${from}) ORDER BY start,id`),
    rows<{ date: string }>(cx, sql`SELECT date FROM nutrition_days WHERE owner=${owner} AND date BETWEEN ${from} AND ${to} ORDER BY date`),
    rows<Recovery>(cx, sql`SELECT date,sleep,steps,note,"noteCreatedAt","noteMarked"
      FROM recovery_entries WHERE owner=${owner} AND date BETWEEN ${from} AND ${to} ORDER BY date`),
    rows<Habit>(cx, sql`SELECT * FROM recovery_habits h WHERE h.owner=${owner} AND h.kind='supplement' AND (
      (h.start<=${to} AND (h."end" IS NULL OR h."end">=${from}))
      OR EXISTS (SELECT 1 FROM recovery_checks c WHERE c.owner=h.owner AND c.habit=h.id AND c.date BETWEEN ${from} AND ${to})
      OR EXISTS (SELECT 1 FROM recovery_supplement_overrides o WHERE o.owner=h.owner AND o.habit=h.id AND o.date BETWEEN ${from} AND ${to}))
      ORDER BY h.start,h.name`),
    rows<Mark>(cx, sql`SELECT c.date,c.habit,1 taken,NULL dose,NULL unit FROM recovery_checks c
      WHERE c.owner=${owner} AND c.date BETWEEN ${from} AND ${to} ORDER BY c.date,c.habit`),
    rows<Mark>(cx, sql`SELECT date,habit,taken,dose,unit FROM recovery_supplement_overrides
      WHERE owner=${owner} AND date BETWEEN ${from} AND ${to} ORDER BY date,habit`),
  ])
  assert(profile, 409, 'Сначала заполните профиль.')

  const currentPeriod = [...periods].reverse().find((p) => includesDate(p, on))
  const currentStage = [...stages].reverse().find((s) => includesDate(s, on))
  const currentHabits = habits.filter((h) => supplementCovers(h, on))
  const workoutVersions = new Set(workouts.map((w) => w.versionId))
  const versionNames = new Map<string, string>()
  const plans: string[] = []
  const history: string[] = []
  for (const program of programs) {
    const programDays = days.filter((d) => d.programId === program.id)
    const visible = versions.filter((v) => v.programId === program.id)
    const current = visible[0]
    if (!current) continue
    const activePlan = planRows(programDays, JSON.parse(current.days))
    const label = `Версия ${current.number} · ${current.activeOn}`
    const signed = new Map<string, { label: string; notes: Set<string> }>()
    const signature = (plan: ReturnType<typeof planRows>) => JSON.stringify(plan.map(({ name, text }) => [name, text]))
    signed.set(signature(activePlan), { label, notes: new Set([current.overview.trim() ?? '']) })
    versionNames.set(current.id, label)
    plans.push(section(markdownCell(program.name), [
      label + (program.id === currentPeriod?.programId ? ' · действует на выбранную дату' : ''),
      ...planContent(activePlan), current.overview.trim() ? section('Замечания', [markdownText(current.overview)], 4) : '',
    ], 3))
    for (const version of visible.slice(1)) {
      if (version.activeOn < from && !workoutVersions.has(version.id) && version.date < from) continue
      const plan = planRows(programDays, JSON.parse(version.days))
      const name = `Версия ${version.number} · ${version.activeOn}`
      const key = signature(plan)
      const duplicate = signed.get(key)
      const overview = version.overview.trim()
      if (duplicate?.notes.has(overview)) {
        versionNames.set(version.id, name + ' (план совпадает с ' + duplicate.label + ')')
        continue
      }
      versionNames.set(version.id, name)
      if (duplicate) duplicate.notes.add(overview)
      else signed.set(key, { label: name, notes: new Set([overview]) })
      history.push(section(`${markdownCell(program.name)} · ${name}`, [
        duplicate ? `План совпадает с: ${duplicate.label}.` : planContent(plan).join('\n\n'),
        overview ? section('Замечания', [markdownText(version.overview)], 4) : '',
      ], 3))
    }
  }
  const periodTable = (entries: Period[]) => table<Period>([
    ['Программа', (p) => p.name], ['Начало', (p) => p.start], ['Окончание', (p) => p.end ? p.end + (p.endExclusive ? ' (переход к другой программе)' : '') : 'Открытый период'],
    ['Тренировок/нед.', (p) => p.days], ['Длительность, мин.', (p) => p.minutes],
  ], entries)
  const nutritionPlan = (entries: NutritionStage[]) => table<NutritionStage>([
    ['Этап', (s) => stageLabels[s.stage]], ['Начало', (s) => s.start], ['Окончание', (s) => s.end ?? 'Открытый период'],
    ['Цель, кг', (s) => s.weight], ['Цель жира, %', (s) => s.fat], ['Целевая дата', (s) => s.targetDate],
    ['Темп, кг/нед.', (s) => s.weeklyRate], ['Ккал/день', (s) => s.kcal], ['Белки, г', (s) => s.protein],
    ['Жиры, г', (s) => s.fatGrams], ['Углеводы, г', (s) => s.carbs],
  ], entries)
  const supplementsPlan = (entries: Habit[]) => table<Habit>([
    ['Добавка', (h) => h.name], ['Начало', (h) => h.start], ['Окончание', (h) => h.end ?? (h.archived ? 'Не указано' : 'Открытый период')],
    ['Плановая доза', doseText], ['Автоотметка', (h) => h.autoMark ? 'Да' : 'Нет'],
  ], entries)
  const markMap = new Map([...checks, ...overrides].map((m) => [JSON.stringify([m.date, m.habit]), m]))
  const habitsById = new Map(habits.map((h) => [h.id, h]))
  const marks = [...markMap.values()].filter((m) => habitsById.has(m.habit))
    .sort((a, b) => a.date.localeCompare(b.date) || habitsById.get(a.habit)!.name.localeCompare(habitsById.get(b.habit)!.name))
  const shortNotes = [
    ...workouts.map((w) => ({ ...w, source: `Тренировка · ${w.day}` })),
    ...measures.map((m) => ({ ...m, source: 'Замер' })),
    ...recovery.map((r) => ({ ...r, source: 'Восстановление' })),
  ].filter((n) => n.note.trim()).sort((a, b) => a.date.localeCompare(b.date) || (a.noteCreatedAt ?? '').localeCompare(b.noteCreatedAt ?? ''))
  const latest = new Map<string, { date: string; value: number }>()
  const readings = measures.map(({ date, values }) => {
    const parsed = JSON.parse(values) as Values
    if (date <= on) {
      for (const [metric, value] of Object.entries(parsed)) latest.set(metric, { date, value })
    }
    return { date, parsed }
  })
  function photoHistory(title: string, library: PhotoExport) {
    const counts = new Map<string, number>()
    for (const photo of library.entries) {
      const date = photo.date ?? zonedDate(zone, new Date(photo.addedAt))
      if (date >= from && date <= to) counts.set(date, (counts.get(date) ?? 0) + 1)
    }
    const rows = [...counts].sort(([a], [b]) => a.localeCompare(b))
    const total = rows.reduce((sum, [, count]) => sum + count, 0)
    return section(title, [
      `Снимков за период: ${total}.`,
      table([['Дата', ([date]) => date], ['Снимков', ([, count]) => count]], rows),
      library.unavailable ? `Недоступных записей: ${library.unavailable}.` : '',
    ])
  }
  const snapshot = Object.entries(metrics).flatMap(([key, name]) => {
    const reading = latest.get(key)
    return reading ? [[name, `${markdownCell(reading.value)} ${key === 'weight' ? 'кг' : 'см'} · ${reading.date}`]] : []
  })
  const snapshotRows = [
    ...(currentPeriod ? [['Программа', currentPeriod.name]] : []),
    ...(currentStage ? [['Этап питания', stageLabels[currentStage.stage]]] : []),
    ...snapshot,
  ]

  return [
    '# Культура', `Период: ${from} — ${to}. Часовой пояс: ${zone}. Даты указаны в формате ГГГГ-ММ-ДД.`,
    'Пропуск значения означает отсутствие записи. Плановые показатели отделены от фактических.',
    section('Profile', [table<[string, unknown]>([['Показатель', (r) => r[0]], ['Значение', (r) => r[1]]], [
      ['Имя', profile.name], ['Дата рождения', profile.birth], ['Рост, см', profile.height],
      ...(profile.sex ? [['Пол', profile.sex === 'male' ? 'Мужской' : 'Женский'] as [string, unknown]] : []),
      ['Начало дневника', profile.diaryStartedOn],
    ])]),
    section('Current State', snapshotRows.length ? [`По состоянию на ${on}.`,
      table([['Показатель', (r) => r[0]], ['Значение', (r) => r[1]]], snapshotRows)] : []),
    section('Progress', [
      section('Фактические замеры', [table([['Дата', (m) => m.date],
        ...Object.entries(metrics).filter(([metric]) => readings.some((m) => m.parsed[metric as keyof Values] !== undefined))
          .map(([metric, name]): [string, (m: typeof readings[number]) => unknown] =>
            [name + (metric === 'weight' ? ', кг' : ', см'), (m) => m.parsed[metric as keyof Values]])], readings)], 3),
      section('Личные рекорды', [table<PersonalRecord>([['Дата', (r) => r.date], ['Упражнение', (r) => r.name],
        ['Масса, кг', (r) => r.weight], ['Повторения', (r) => r.reps]], records)], 3),
    ]),
    section('Training', [
      section('Действующий период (план)', [periodTable(currentPeriod ? [currentPeriod] : [])], 3),
      ...plans,
      section('Выполненные тренировки', [table<Training>([
        ['Дата', (w) => w.date], ['Программа', (w) => w.dayId === ACCESSORY_ROUTINE_ID ? null : w.program],
        ['День', (w) => w.day], ['Оценка (1–4)', (w) => w.rating],
        ['Версия плана', (w) => w.versionId ? versionNames.get(w.versionId) : null],
      ], workouts)], 3),
    ]),
    section('Nutrition', [
      section('Действующие цели питания (план)', [nutritionPlan(currentStage ? [currentStage] : [])], 3),
      section('Дни с отметкой выполнения плана', [table([['Дата', (n) => n.date]], nutrition)], 3),
    ]),
    section('Recovery', [table<Recovery>([['Дата', (r) => r.date], ['Сон, ч', (r) => r.sleep], ['Шаги', (r) => r.steps]],
      recovery.filter((r) => r.sleep !== null || r.steps !== null))]),
    section('Supplements', [
      section('Действующая схема приёма (план)', [supplementsPlan(currentHabits)], 3),
      section('Сохранённые отметки', marks.length ? [
        'Автоотметки без отдельной сохранённой записи не включены. Доза указана только при её фиксации для конкретного дня.',
        table<Mark>([['Дата', (m) => m.date], ['Добавка', (m) => habitsById.get(m.habit)!.name],
          ['Отметка', (m) => m.taken ? 'Принято' : 'Пропущено'], ['Зафиксированная доза', (m) => m.unit && m.taken ? doseText({ dose: m.dose, unit: m.unit }) : null]], marks),
      ] : [], 3),
    ]),
    photoHistory('Блюдо', photos.bludo),
    photoHistory('Поза', photos.pose),
    section('Journal', [
      section('Короткие заметки', shortNotes.map((n) => section(
        `${markdownNoteDate(n.date, n.noteCreatedAt, zone)} · ${markdownCell(n.source)}${n.noteMarked ? ' · Отмечено' : ''}`,
        [markdownText(n.note)], 4)), 3),
      section('Записи', noteContent(notes, zone), 3),
    ]),
    section('History', [
      section('Периоды программ', [periodTable(periods.filter((p) => p.id !== currentPeriod?.id))], 3),
      section('Этапы питания (план)', [nutritionPlan(stages.filter((s) => s.id !== currentStage?.id))], 3),
      section('Прошлые схемы приёма добавок', [supplementsPlan(habits.filter((h) => !currentHabits.includes(h)))], 3),
      ...history,
    ]),
  ].filter(Boolean).join('\n\n') + '\n'
}
