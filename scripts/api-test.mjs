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
  const today = (await state()).today,
    id = randomUUID
  const profile = {
    name: 'Проверка',
    birth: '1995-04-15',
    height: 180,
    sex: 'male',
    zone: 'Europe/Moscow',
    startedOn: null,
  }
  const onboard = { kind: 'onboard', profile, weight: 85, id: id() }
  const first = await save(onboard)
  await call('changes', first)
  await save(onboard, 409)
  assert.equal((await state()).measurements.length, 1)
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
  const record = { id: id(), date: today, values: { chest: 100, biceps: 36 } }
  await save({ kind: 'measurement', entry: record })
  const latest = await state()
  assert.equal(latest.measurements[1].values.biceps, 36)
  await call('changes', { revision: 0, requestId: id(), change: { kind: 'profile', profile } }, 409)
  const st = {
    id: id(),
    stage: 'maintenance',
    start: '2020-01-01',
    end: null,
    targetDate: null,
    weight: 80,
    fat: null,
    kcal: 2500,
    protein: 150,
    fatGrams: 75,
    carbs: 300,
  }
  await save({ kind: 'stage', entry: st, close: false })
  const next = { ...st, id: id(), stage: 'gain', start: '2020-02-01' }
  await save({ kind: 'stage', entry: next, close: false }, 409)
  await save({ kind: 'stage', entry: next, close: true })
  assert.equal((await state()).stages.find((s) => s.id === st.id).end, '2020-01-31')
  await save({
    kind: 'period',
    entry: { id: id(), programId: 'ppl', start: '2020-01-01', end: null, days: 3, minutes: 80 },
    close: false,
  })
  const version = (await state()).versions[0]
  const workout = { id: id(), date: today, dayId: 'pull', rating: 9, note: 'Тяга' }
  await save({ kind: 'workout', entry: workout })
  await save({ kind: 'plan', id: id(), programId: 'ppl', key: 'pull', text: 'Weighted Pull-Up - 15 кг' })
  await save({ kind: 'workout', entry: { ...workout, rating: 10 } })
  assert.equal((await state()).workouts[0].versionId, version.id)
  await save({ kind: 'workout', entry: { ...workout, id: id() } })
  assert.notEqual((await state()).workouts.at(-1).versionId, version.id)
  const habit = { id: id(), kind: 'supplement', name: 'Добавка', archived: false }
  await save({ kind: 'habit', entry: habit })
  await save({ kind: 'recovery', entry: { date: today, sleep: 8, walk: 45, note: '', checks: [habit.id] } })
  await save({ kind: 'record', entry: { id: id(), name: 'Leg Press', weight: 220, date: null } })
  await save({ kind: 'workout', entry: { ...workout, dayId: 'wrong' } }, 400)
  const backup = (await call('backup')).json
  assert(!JSON.stringify(backup).includes(auth.password))
  await save({ kind: 'delete', table: 'measurements', id: record.id })
  const invalid = structuredClone(backup)
  invalid.data.recovery[0].checks = [id()]
  await save({ kind: 'restore', backup: invalid }, 400)
  assert.equal((await state()).measurements.length, 1)
  for (let i = 0; i < 2; i++) await save({ kind: 'restore', backup })
  assert.deepEqual((await call('backup')).json, backup)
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
  assert.equal((await state()).workouts.length, 2)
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
        change: { kind: 'record', entry: { id: id(), name: 'Cable Row', weight: 40, date: today } },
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
    'API: регистрация, доступ, повторы, периоды, версии, замеры, восстановление, JSON, pg_restore, сброс пароля, конкурентная запись, перезапуск и ограничение входа прошли проверку.',
  )
})
