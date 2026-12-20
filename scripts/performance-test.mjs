import { _electron, expect } from '@playwright/test'
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createDemo } from './fixtures/demo.mjs'
import assert from 'node:assert/strict'

const build = resolve(process.argv[2] || 'dist-desktop')
const photos = process.argv[3]
const minutes = Number(process.argv[4] || 0)
const log = data => console.log(JSON.stringify(data))
const errors = []
async function seed(dir, extended) {
  createDemo(dir, db => {
    if (extended) {
      db.exec("UPDATE profiles SET diaryStartedOn='2025-12-01'")
      for (const offset of [91, 182, 273]) {
        for (const table of ['workouts', 'measurements', 'measurement_values', 'recovery_entries']) {
          const fields = db.prepare('PRAGMA table_info(' + table + ')').all().map(({ name }) => {
            if (name === 'date') return "date(date,'-" + offset + " days')"
            if (name === 'id' || name === 'series') return "printf('%08x'," + offset + ") || substr(" + name + ",9)"
            return '"' + name + '"'
          })
          const original = table === 'measurement_values'
            ? "series IN (SELECT id FROM measurements WHERE date BETWEEN '2026-09-01' AND '2026-11-30')" : "date BETWEEN '2026-09-01' AND '2026-11-30'"
          db.exec('INSERT INTO ' + table + ' SELECT ' + fields.join(',') + ' FROM ' + table + ' WHERE ' + original)
        }
      }
    }
  })
  if (extended && photos) {
    for (const name of ['bludo', 'progress-photos'])
      await cp(join(photos, name, 'Entries'), join(dir, name, 'Entries'), { recursive: true })
  }
}
async function launch(dir, name, work) {
  const start = performance.now()
  const app = await _electron.launch({ args: [build, '--kultura-test', '--user-data-dir=' + dir] })
  try {
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    await page.locator('.journal-summary').waitFor()
    log({ name, startup: Math.round(performance.now() - start) })
    if (work) await work(page, app)
  } finally { await app.close() }
}
async function exercise(page, app) {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1240, height: 890 })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  await app.evaluate(() => {
    const { DatabaseSync, StatementSync } = process.getBuiltinModule('node:sqlite')
    globalThis.timings = { prepare: [0, 0], all: [0, 0] }
    for (const [prototype, key] of [[DatabaseSync.prototype, 'prepare'], [StatementSync.prototype, 'all']]) {
      const original = prototype[key]
      prototype[key] = function (...args) {
        const start = performance.now()
        try { return original.apply(this, args) }
        finally {
          globalThis.timings[key][0]++
          globalThis.timings[key][1] += performance.now() - start
        }
      }
    }
  })
  const requests = new Map()
  page.on('request', request => {
    if (request.url().includes('/api/')) requests.set(request, performance.now())
  })
  const api = {}
  page.on('requestfailed', request => requests.delete(request))
  page.on('requestfinished', request => {
    if (!requests.has(request)) return
    const key = new URL(request.url()).pathname
    const data = api[key] ??= [0, 0]
    data[0]++
    data[1] += performance.now() - requests.get(request)
    requests.delete(request)
  })
  const sample = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const values = Object.fromEntries(metrics.map(m => [m.name, m.value]))
    const processes = await app.evaluate(({ app }) => app.getAppMetrics().map(p =>
      [p.type, p.memory.workingSetSize, p.cpu.percentCPUUsage]))
    log({ at: Date.now(), api, sql: await app.evaluate(() => globalThis.timings), processes, heap: values.JSHeapUsedSize, nodes: values.Nodes,
      listeners: values.JSEventListeners, layout: values.LayoutCount, script: values.ScriptDuration })
  }
  await page.evaluate(() => {
    window.tasks = []
    new PerformanceObserver(list => window.tasks.push(...list.getEntries().map(t => t.duration)))
      .observe({ type: 'longtask' })
  })
  async function action(name, selector, ready, hold = 0) {
    const row = await page.evaluate(async ({ name, selector, ready, hold }) => {
      const target = document.querySelector(selector)
      if (!target) throw Error(location.pathname + ' ' + selector)
      const start = performance.now()
      const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))
      const frames = []
      let first, content, previous = start
      if (!hold) target.click()
      while (true) {
        const now = await frame()
        const elapsed = now - start
        if (elapsed > 10000) throw Error(name + ' ' + location.pathname + ' ' + document.body.innerText.slice(0,150))
        if (first) frames.push(Math.round((now - previous) * 10) / 10)
        first ??= elapsed
        previous = now
        if (hold) target.scrollTop = (target.scrollHeight - target.clientHeight) * Math.sin(Math.PI * Math.min(1, elapsed / hold))
        if (!content && document.querySelector(ready) && !document.querySelector('main .skeleton-block')) content = elapsed
        if (content && elapsed >= hold && !document.querySelector('.bludo-transition:not([hidden])')) break
      }
      await frame()
      return { name, first, content, end: previous - start, frames }
    }, { name, selector, ready, hold })
    log(row)
  }
  const home = () => action('Дневник', 'nav a[href="/"]', '.journal-summary')
  const programs = () => action('Тренировки', 'nav a[href="/programs"]', '.program-tile')
  const account = () => action('Профиль', 'nav a[href="/profile"]', '.chronology')
  const nutrition = () => action('Питание', 'nav a[href="/nutrition"]', '.bludo-link')
  const progress = () => action('Прогресс', 'a[href="/progress"]', '.progress-history')
  const stats = () => action('Статистика', '.training-statistics-link', '.training-stats-groups button')
  const graph = async kind => {
    const sel = '.' + kind + '-card .weight-toggle'
    const id = '#' + kind + '-history'
    await action(kind, sel, id + ' .weight-frame')
    await action(kind + '-all', id + ' .history-periods button:last-child', id + ' .series-svg')
    await action(kind + '-close', sel, id + '[data-open="false"]')
  }
  async function feed(name, scroll) {
    if (!minutes && cycle === 1) await page.locator('[data-bludo-motion=enter]').hover()
    if (!minutes && cycle === 2) await page.waitForTimeout(5100)
    await action(name, '[data-bludo-motion=enter]', '.photo-diary-photo[data-print=ready]')
    if (!cycle && process.env.KULTURA_FRAMES) {
      const { data } = await cdp.send('Page.captureScreenshot', { clip: { x: 0, y: 0, width: 1240, height: 890, scale: 0.4 } })
      await writeFile(join(process.env.KULTURA_FRAMES, name + '.png'), Buffer.from(data,'base64'))
    }
    if (scroll) {
      await action(name + '-scroll', '.photo-diary-feed', '.photo-diary-photo[data-print=ready]', 3500)
      assert.equal(await page.locator('.photo-diary-photo').count(), 40)
      assert.equal(await page.locator('[data-print=failed]').count(), 0)
    }
    await action(name + '-exit', '[data-bludo-motion=exit]', '[data-bludo-motion=enter]')
  }
  await sample()
  await programs()
  await stats()
  await action('День', '.training-stats-groups button', '.training-timeline-title')
  await action('Обзор', '.training-stats-header button.back', '.training-stats-groups')
  await programs()
  await action('План', '.program-tile a', '.program-grid')
  await home()
  await graph('weight')
  await graph('rating')
  await action('Восстановление', 'a[href^="/recovery"]', '.recovery-day')
  await action('По месяцам', '.recovery-charts button:last-child', '.recovery-charts button:last-child[aria-pressed=true]')
  await action('По дням', '.recovery-charts button:first-child', '.recovery-charts button:first-child[aria-pressed=true]')
  await account()
  for (const i of [2, 3, 1]) {
    const mode = '.chronology-scales button:nth-child(' + i + ')'
    await action('Масштаб ' + i, mode, mode + '[aria-pressed=true]')
  }
  await action('Заметки', '.profile-notes', '.notes-feed')
  await home()
  for (let i = 0; i < 30; i++) {
    await nutrition()
    await programs()
    await account()
    await home()
    await action('Масса', '.weight-card button', '#weight-history[data-open=true]')
    await action('Закрыть', '.weight-card button', '#weight-history[data-open=false]')
  }
  const deadline = Date.now() + minutes * 60000
  let cycle = 0
  do {
    await progress()
    if (photos) await feed('Поза', cycle === 0 || minutes > 0)
    await nutrition()
    if (photos) await feed('Блюдо', cycle === 0 || minutes > 0)
    await programs()
    await stats()
    await home()
    await graph('weight')
    if (minutes) {
      await action('Добавление', '.journal-calendar section.panel button:not(:disabled)', '[role=dialog]')
      await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).click()
      await page.locator('[role=dialog]').waitFor({ state: 'hidden', timeout: 3000 })
      await account()
      await action('Недели', '.chronology-scales button:nth-child(2)', '.chronology-scales button:nth-child(2)[aria-pressed=true]')
      await home()
      await page.waitForTimeout(1000)
    }
    if (++cycle % 5 === 0 || !minutes) await sample()
  } while (cycle < 3 || Date.now() < deadline)
  await page.waitForTimeout(1500)
  await sample()
  await cdp.send('HeapProfiler.collectGarbage')
  await sample()
  const tasks = await page.evaluate(() => window.tasks)
  for (const kind of ['weight', 'rating']) {
    const toggle = page.locator('.' + kind + '-card .weight-toggle')
    await toggle.click()
    const panel = page.locator('#' + kind + '-history')
    const periods = panel.locator('.history-periods button')
    await periods.first().waitFor()
    assert.equal(await periods.count(), 5)
    for (const index of [1, 2, 3, 0, 4]) {
      const button = periods.nth(index)
      await button.hover()
      await button.focus()
      await expect(button).toBeFocused()
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      assert.equal(await panel.locator('[aria-pressed=true]').count(), 1)
    }
    const chart = panel.getByRole('slider')
    await chart.hover({ position: { x: 10, y: 30 } })
    const point = await chart.getAttribute('aria-valuenow')
    await chart.hover({ position: { x: (await chart.boundingBox()).width - 10, y: 30 } })
    assert.notEqual(await chart.getAttribute('aria-valuenow'), point)
    await toggle.click()
    assert.equal(api['/api/' + kind + '-history'][0], 1)
  }
  log({ tasks, cycle, errors })
  assert.deepEqual(errors, [])
}
async function run(extended) {
  const dir = await mkdtemp(join(tmpdir(), 'kultura-perf-'))
  try {
    await seed(dir, extended)
    if (extended) await launch(dir, 'extended', exercise)
    else {
      await launch(dir, 'cold')
      await launch(dir, 'warm')
    }
  } finally { await rm(dir, { recursive: true, force: true }) }
}
if (!minutes) {
  for (let i = 0; i < 5; i++) await run(false)
}
await run(true)
