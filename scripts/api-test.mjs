import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { withStack } from './test-stack.mjs'
await withStack(async ({ origin, setup, compose, env, project }) => {
  const auth = { username: 'athlete', password: randomUUID() }
  let cookies = '',
    revision = 0
  async function call(path, body, expected = 200, custom = {}) {
    const res = await fetch(origin + '/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Origin: origin,
        'X-Kultura-Request': '1',
        'Content-Type': 'application/json',
        Cookie: cookies,
        ...custom,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = await res.json()
    assert.equal(res.status, expected, path + ' ' + JSON.stringify(json).slice(0, 250))
    return { json, cookie: res.headers.get('set-cookie')?.split(';')[0] }
  }
  const state = async () => (await call('state?from=2000-01-01&to=2099-12-31&program=ppl')).json
  async function save(change, expected = 200) {
    const body = { requestId: randomUUID(), revision, change },
      res = await call('changes', body, expected)
    if (expected === 200) revision = res.json.revision
    return body
  }
  await call('weight-history?to=2020-01-01', undefined, 401)
  await call('state', undefined, 401)
  const token = new URL(setup).hash.slice(1)
  await call('register', { ...auth, token }, 403, { Origin: 'https://wrong.invalid' })
  cookies = (await call('register', { ...auth, token })).cookie
  assert.equal(compose('exec', '-T', 'api', 'node', 'dist-api/server/cli.js', 'open').trim(), origin)
  await call('register', { ...auth, token }, 403)
  assert.equal((await state()).profile, null)
  assert.equal((await state()).programs.length, 3)
  const id = randomUUID
  const profile = {
    name: 'Проверка',
    birth: '1995-04-15',
    height: 180,
    sex: 'male',
    zone: 'Europe/Moscow',
  }
  const onboard = { kind: 'onboard', profile, weight: 85, id: id() }
  const first = await save(onboard)
  await call('changes', first)
  await save(onboard, 409)
  const initialized = await state()
  const { today } = initialized
  assert.equal(initialized.measurements.length, 1)
  const older = id(),
    newer = id()
  const past = '2001-01-01'
  await save({ kind: 'measurement', entry: { id: older, date: past, values: { weight: 80 } } })
  await save({ kind: 'measurement', entry: { id: newer, date: past, values: { weight: 81 } } })
  assert.deepEqual((await call('weight-history?to=' + past)).json, [{ date: past, weight: 81 }])
  assert.deepEqual((await call('weight-history?to=2000-12-31')).json, [])
  await save({ kind: 'delete', table: 'measurements', id: newer })
  assert.deepEqual((await call('weight-history?to=' + past)).json, [{ date: past, weight: 80 }])
  await save({ kind: 'delete', table: 'measurements', id: older })
  const record = { id: id(), date: today, note: 'Утренний замер', values: { chest: 100, biceps: 36 } }
  await save({ kind: 'measurement', entry: record })
  const latest = await state()
  const savedMeasurement = latest.measurements.find((entry) => entry.id === record.id)
  assert.equal(savedMeasurement.values.biceps, 36)
  assert.equal(savedMeasurement.note, record.note)
  assert.equal(latest.latestWeight, 85)
  assert.equal(latest.profile.diaryStartedOn, latest.today)
  await save({ kind: 'profile', profile }, 400)
  const st = {
    id: id(),
    stage: 'maintenance',
    start: '2020-01-01',
    end: null,
    targetDate: '2020-03-01',
    weeklyRate: 0,
    weight: 80,
    fat: null,
    kcal: 2500,
    protein: 150,
    fatGrams: 75,
    carbs: 300,
  }
  await save({ kind: 'stage', entry: { ...st, targetDate: null }, close: false }, 400)
  await save({ kind: 'stage', entry: { ...st, weeklyRate: undefined }, close: false }, 400)
  await save({ kind: 'stage', entry: st, close: false })
  const next = { ...st, id: id(), stage: 'gain', start: '2020-02-01', weeklyRate: 0.3 }
  await save({ kind: 'stage', entry: next, close: false }, 409)
  await save({ kind: 'stage', entry: next, close: true })
  assert.equal((await state()).stages.find((s) => s.id === st.id).end, '2020-01-31')
  const workout = { id: id(), date: today, dayId: 'pull', rating: 3, note: 'Тяга' }
  await save({ kind: 'workout', entry: workout }, 400)
  const programPeriodId = id()
  await save({
    kind: 'period',
    entry: { id: programPeriodId, programId: 'ppl', start: '2020-01-01', end: null, days: 3, minutes: 80 },
    close: false,
  })
  const version = (await state()).versions[0]
  await save({ kind: 'workout', entry: { ...workout, dayId: 'full-a' } }, 400)
  await save({ kind: 'workout', entry: workout })
  await save({ kind: 'plan', id: id(), programId: 'ppl', key: 'pull', text: 'Weighted Pull-Up - 15 кг' })
  const editedVersion = (await state()).versions[0]
  const restore = await save({ kind: 'plan-approve', programId: 'ppl', edits: { pull: version.days.pull } })
  await call('changes', restore)
  const restoredVersions = (await state()).versions
  assert.deepEqual(restoredVersions.map(({ id, number }) => [id, number]), [[version.id, 1], [editedVersion.id, 2]])
  assert.equal(restoredVersions[0].activeOn, today)
  assert.equal(restoredVersions[0].createdAt, version.createdAt)
  assert.ok(restoredVersions[0].activatedAt > version.activatedAt)
  const workoutAfterRestore = { ...workout, id: id() }
  await save({ kind: 'workout', entry: workoutAfterRestore })
  assert.equal((await state()).workouts.find((entry) => entry.id === workoutAfterRestore.id).versionId, version.id)
  await save({ kind: 'plan-approve', programId: 'ppl', edits: { pull: editedVersion.days.pull } })
  assert.equal((await state()).versions[0].id, editedVersion.id)
  await save({ kind: 'workout', entry: { ...workout, rating: 5 } }, 400)
  await save({ kind: 'workout', entry: { ...workout, rating: 4 } })
  assert.equal((await state()).workouts[0].versionId, version.id)
  await save({ kind: 'workout', entry: { ...workout, id: id() } })
  assert.notEqual((await state()).workouts.at(-1).versionId, version.id)
  await save({ kind: 'version-delete', programId: 'ppl', versionId: version.id })
  assert.deepEqual((await state()).versions.map(({ id, number }) => [id, number]), [[editedVersion.id, 2]])
  await save({ kind: 'delete', table: 'periods', id: programPeriodId })
  await save({ kind: 'workout', entry: { ...workout, note: 'Старую запись можно уточнить' } })
  assert.equal((await state()).workouts[0].versionId, null)
  const habit = { id: id(), kind: 'supplement', name: 'Добавка', archived: false, start: '2020-01-01', end: null }
  await save({ kind: 'habit', entry: { ...habit, start: undefined } }, 400)
  await save({ kind: 'habit', entry: { ...habit, end: '2019-12-31' } }, 400)
  await save({ kind: 'habit', entry: habit })
  assert.equal((await state()).habits[0].end, null)
  await save({ kind: 'recovery', entry: { date: today, sleep: 8, steps: 8500, note: '', checks: [habit.id] } })
  await save({ kind: 'recovery', entry: { date: today, sleep: 8, steps: 8500, note: '', supplementMarks: [{ id: habit.id, taken: false }] } })
  await save({ kind: 'habit', entry: { ...habit, archived: true } })
  await save({ kind: 'record', entry: { id: id(), name: 'Barbell Bench Press', weight: 100, date: null, reps: 2 } })
  await save({ kind: 'workout', entry: { ...workout, dayId: 'wrong' } }, 400)
  const second = (await call('login', auth)).cookie
  await call('logout', {})
  await call('state', undefined, 401)
  cookies = second
  compose('down')
  compose('up', '-d', '--wait', '--wait-timeout', '120')
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(origin + '/api/health')).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  const restarted = await state()
  assert.equal(restarted.workouts.length, 2)
  assert.equal(restarted.stages[0].weeklyRate, 0.3)
  assert.equal(restarted.recovery[0].steps, 8500)
  assert.deepEqual(restarted.recovery[0].checks, [habit.id])
  assert.deepEqual(restarted.supplementOverrides, [{ date: restarted.today, habit: habit.id, taken: false }])
  assert.equal(restarted.records[0].reps, 2)
  assert.equal(restarted.measurements.find((m) => m.id === record.id).values.chest, 100)
  assert.equal(restarted.habits[0].start, habit.start)
  assert.equal(restarted.habits[0].end, restarted.today)
  assert.equal(restarted.measurements.find((m) => m.id === record.id).note, record.note)
  const directory = mkdtempSync(join(tmpdir(), 'kultura-dump-'))
  try {
    const dump = join(directory, 'backup.dump')
    execFileSync('sh', ['scripts/backup.sh', dump], { env: { ...env, COMPOSE_PROJECT_NAME: project } })
    compose('exec', '-T', 'db', 'createdb', '-U', 'kultura', 'restore_check')
    execFileSync(
      'docker',
      [
        'compose',
        '-p',
        project,
        'exec',
        '-T',
        'db',
        'pg_restore',
        '--exit-on-error',
        '--single-transaction',
        '-U',
        'kultura',
        '-d',
        'restore_check',
      ],
      { env, input: readFileSync(dump) },
    )
    assert.equal(
      compose(
        'exec',
        '-T',
        'db',
        'psql',
        '-At',
        '-U',
        'kultura',
        '-d',
        'restore_check',
        '-c',
        'SELECT count(*) FROM workouts',
      ).trim(),
      '2',
    )
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
  const newPassword = randomUUID()
  execFileSync(
    'docker',
    ['compose', '-p', project, 'exec', '-T', 'api', 'node', 'dist-api/server/cli.js', 'reset-password'],
    { env, input: newPassword },
  )
  await call('state', undefined, 401)
  auth.password = newPassword
  cookies = (await call('login', auth)).cookie
  const baseRevision = revision
  const write = () =>
    call(
      'changes',
      {
        requestId: id(),
        revision: baseRevision,
        change: { kind: 'record', entry: { id: id(), name: 'Barbell Back Squat', weight: 120, date: today, reps: 1 } },
      },
      200,
    )
  const outcomes = await Promise.allSettled([write(), write()])
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await state()).revision, baseRevision + 1)
  await call('login', { ...auth, password: 'wrong' }, 401)
  for (let i = 0; i < 11; i++)
    await fetch(origin + '/api/login', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Kultura-Request': '1' },
      body: JSON.stringify({ ...auth, password: 'wrong' }),
    })
  await call('login', auth, 429)
  console.log(
    'API: регистрация, доступ, повторы, периоды, версии, замеры, восстановление, pg_restore, сброс пароля, конкурентная запись, перезапуск и ограничение входа прошли проверку.',
  )
})
