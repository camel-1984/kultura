import { _electron, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createDemo } from './fixtures/demo.mjs'

const screenshots = process.env.KULTURA_STATISTICS_SCREENSHOTS
const longTitle = 'Темповая тренировка с непривычно длинным названием архивного дня номер '

async function run(prepare, test) {
  const profile = await mkdtemp(join(tmpdir(), 'kultura-statistics-test-'))
  let app
  try {
    const expected = createDemo(profile, db => {
      const { zone } = db.prepare('SELECT zone FROM profiles').get()
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())
      return prepare(db, today)
    })
    app = await _electron.launch({ args: [resolve('dist-desktop'), '--kultura-test', '--user-data-dir=' + profile] })
    const page = await app.firstWindow()
    const heading = page.getByRole('heading', { name: 'Статистика', exact: true })
    await page.getByRole('link', { name: 'Тренировки', exact: true }).click()
    const launch = page.getByRole('link', { name: 'Статистика', exact: true })
    const add = page.getByRole('button', { name: 'Новая программа' })
    assert.ok((await launch.boundingBox()).x < (await add.boundingBox()).x)
    await launch.focus()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.evaluate(() => document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'training-orbit-enter') document.body.dataset.testOrbitEntered = 'true'
    }))
    await page.keyboard.press('Enter')
    await expect(heading).toBeVisible()
    const back = page.getByRole('link', { name: '← Тренировки', exact: true })
    await expect(back).toHaveClass('back')
    const backBox = await back.boundingBox()
    const headingBox = await heading.boundingBox()
    assert.ok(backBox.y + backBox.height <= headingBox.y)
    assert.equal(backBox.x, headingBox.x)
    await test(page, app, expected)
  } finally {
    await app?.close()
    await rm(profile, { force: true, recursive: true })
  }
}

async function noScroll(page) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.scrollingElement
    const stage = document.querySelector('.training-stats-stage').getBoundingClientRect()
    const scene = document.querySelector('.training-stats').getBoundingClientRect()
    const nav = document.querySelector('.app-header nav').getBoundingClientRect()
    const bottom = nav.top > stage.top ? nav.top : innerHeight
    return {
      fitsPage: root.scrollWidth <= innerWidth && root.scrollHeight <= innerHeight,
      fitsNav: scene.bottom <= bottom + 1,
      stageWidth: stage.width > 180,
      stageHeight: stage.height > 120,
    }
  })).toEqual({ fitsPage: true, fitsNav: true, stageWidth: true, stageHeight: true }).catch(async (error) => {
    console.log(await page.evaluate(() => Object.fromEntries(['.app-header', '.training-stats', '.training-stats-header',
      '.training-stats-stage', '.training-stats-controls', '.app-header nav'].map((name) =>
      [name, document.querySelector(name)?.getBoundingClientRect().toJSON()]))))
    await screenshot(page, 'failure')
    throw error
  })
}

async function symmetricalMetrics(metrics) {
  await expect.poll(() => metrics.evaluate((element) => {
    const [left, right] = [...element.children].map((item) => item.getBoundingClientRect())
    const stage = element.closest('.training-stats-stage').getBoundingClientRect()
    return Math.abs(left.width - right.width) < 1 && Math.abs(left.height - right.height) < 1 &&
      Math.abs(left.top - right.top) < 1 && Math.abs(left.left + right.right - stage.left - stage.right) < 1 &&
      left.top >= stage.top && right.bottom <= stage.bottom
  })).toBe(true)
}

async function screenshot(page, name) {
  if (screenshots) await page.screenshot({ path: join(screenshots, name + '.png') })
}

function themed(app, mode, width, height) {
  return app.evaluate(({ nativeTheme, BrowserWindow }, dimensions) => {
    nativeTheme.themeSource = dimensions.mode
    BrowserWindow.getAllWindows()[0].setSize(dimensions.width, dimensions.height)
  }, { mode, width, height })
}

function hideProgram(db, today) {
  db.prepare("UPDATE program_template_days SET hidden=1 WHERE id='pull'").run()
  db.prepare("UPDATE program_templates SET hidden=1 WHERE id='ppl'").run()
  const total = db.prepare('SELECT count(*) n FROM workouts WHERE date<=?').get(today).n
  const groups = db.prepare('SELECT count(DISTINCT "dayId") n FROM workouts WHERE date<=?').get(today).n
  const pullCount = db.prepare(`SELECT count(*) n FROM workouts WHERE "dayId"='pull' AND date<=?`).get(today).n
  const bestCount = db.prepare('SELECT count(*) n FROM workouts WHERE date<=? GROUP BY substr(date, 1, 7) ORDER BY n DESC LIMIT 1').get(today).n
  return { total, pullCount, bestCount, groups }
}

await run(hideProgram, async (page, app, { total, pullCount, bestCount, groups }) => {
  const consoleErrors = []
  page.on('pageerror', (error) => consoleErrors.push(error.message))
  const group = (name) => page.getByRole('group', { name: 'Тренировочные дни' }).getByRole('button', { name: new RegExp('^' + name + ' Push / Pull / Legs ') })
  const dates = page.getByRole('list', { name: 'Тренировки по датам' })
  const dateLabel = dates.locator('time').last()
  const ring = page.locator('path.training-orbit-sector').first()
  const overviewMetrics = page.locator('.training-overview-metrics')

  await themed(app, 'light', 1240, 890)
  await expect(page.getByTestId('training-total')).toHaveText(String(total))
  await expect(page.getByTestId('training-total')).toHaveCSS('font-weight', '600')
  await expect(group('Pull')).toContainText(String(pullCount))
  await expect(page.locator('body')).toHaveAttribute('data-test-orbit-entered', 'true')
  await expect(page.locator('.training-stats-art')).not.toHaveAttribute('data-intro', 'true')
  await expect(overviewMetrics.locator('dd strong').last()).toHaveText(String(bestCount))
  await symmetricalMetrics(overviewMetrics)
  await expect(page.getByRole('group', { name: 'Тренировочные дни' }).getByRole('button')).toHaveCount(Math.min(groups, 8))
  await noScroll(page)
  await screenshot(page, 'overview-light-wide')
  const hit = page.locator('path.training-orbit-hit').first()
  await expect(hit).toHaveCSS('pointer-events', 'stroke')
  await page.mouse.move(0, 0)
  const restingColor = await ring.evaluate((path) => getComputedStyle(path).stroke)
  let hover
  await expect.poll(async () => {
    hover = await hit.evaluate((path) => {
      const { x, y } = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM())
      return { x, y }
    })
    await page.mouse.move(hover.x, hover.y)
    return ring.evaluate((path) => getComputedStyle(path).stroke)
  }).not.toBe(restingColor)
  await expect(ring).toHaveCSS('transform', 'none')
  await expect(page.getByRole('group', { name: 'Группы тренировок' })).toHaveCount(Number(groups > 8))
  const stage = page.locator('.training-stats-stage')
  const overviewFrame = await stage.boundingBox()

  await page.mouse.click(hover.x, hover.y)
  await expect(dates).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('training-total')).toBeVisible()
  await group('Pull').focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('heading', { name: 'Pull', exact: true })).toBeVisible()
  const allDays = page.getByRole('button', { name: '← Назад', exact: true })
  await expect(allDays).toBeVisible()
  await expect(stage.getByRole('button', { name: '← Назад', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '← Тренировки', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Статистика', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Тренировочные дни' }).getByRole('button')).toHaveCount(Math.min(groups, 8))
  assert.deepEqual(await stage.boundingBox(), overviewFrame)
  await expect(allDays).toBeFocused()
  await expect(overviewMetrics).toHaveCount(0)
  await expect(dateLabel).toHaveText(/\d{2}\.\d{2}/)
  await expect(page.getByRole('combobox', { name: 'Выбрать тренировочный день' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Pull', exact: true })).toHaveCount(0)
  await expect(dates.getByRole('button')).toHaveCount(0)
  await expect(stage.locator('path.training-orbit-sector[d*="H"]')).toHaveCount(1)
  const url = page.url()
  for (const target of [page.getByRole('heading', { name: 'Pull', exact: true }), dateLabel,
    dates.locator('.training-timeline-dot').last()]) {
    const box = await target.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
  await expect(page).toHaveURL(url)
  await expect(dates).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  for (const [theme, width, height, name] of [
    ['dark', 520, 520, 'dark-minimum'], ['light', 520, 520, 'light-minimum'],
    ['dark', 1240, 890, 'dark-wide'], ['light', 1240, 890, 'light-wide'],
  ]) {
    await themed(app, theme, width, height)
    await expect(page.locator('html')).toHaveAttribute('data-kultura-appearance', theme === 'dark' ? 'alternative' : 'classic')
    await noScroll(page)
    await expect(dates.locator('time').first()).toBeVisible()
    await expect(dateLabel).toBeVisible()
    await screenshot(page, 'timeline-' + name)
  }

  await themed(app, 'dark', 520, 520)
  await allDays.focus()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('training-total')).toHaveCSS('font-weight', '700')
  await expect.poll(() => ring.getAttribute('d')).toMatch(/^M.*A/)
  await page.waitForTimeout(660)
  await noScroll(page)
  await symmetricalMetrics(overviewMetrics)
  await screenshot(page, 'overview-dark-minimum')
  await group('Legs').click()
  await expect(page.getByRole('heading', { name: 'Legs', exact: true })).toBeVisible()
  await page.waitForTimeout(700)
  await noScroll(page)
  await screenshot(page, 'legs-dark-minimum')
  await allDays.click()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await group('Push').click()
  await expect(page.getByRole('heading', { name: 'Push', exact: true })).toBeVisible()
  await expect(dateLabel).toBeVisible()
  await page.getByRole('button', { name: '← Назад', exact: true }).click()
  const names = ['Push', 'Pull', 'Legs']
  const colors = []
  for (const name of names) {
    colors.push(await group(name).locator('.training-group-dot').evaluate((dot) => getComputedStyle(dot).backgroundColor))
  }
  assert.equal(new Set(colors).size, names.length)
  await page.getByRole('link', { name: '← Тренировки', exact: true }).click()
  await page.getByRole('button', { name: 'Всё время', exact: true }).click()
  for (const [index, name] of names.entries()) {
    const row = page.locator('.training-entry').filter({ has: page.getByText(name, { exact: true }) }).first()
    await expect(row).toBeVisible()
    assert.equal(await row.evaluate((element) => getComputedStyle(element, '::before').backgroundColor), colors[index])
  }
  assert.deepEqual(consoleErrors, [])
})

await run((db) => db.exec('DELETE FROM workouts'), async (page, app) => {
  await themed(app, 'dark', 520, 520)
  await expect(page.getByText('Сохранённых тренировок пока нет.')).toBeVisible()
  await noScroll(page)
})

await run((db, today) => db.prepare('DELETE FROM workouts WHERE rowid <> (SELECT max(rowid) FROM workouts WHERE date<=?)').run(today), async (page, app) => {
  await themed(app, 'light', 520, 520)
  const total = page.getByTestId('training-total')
  await expect(total).toHaveText('1')
  const group = page.getByRole('group', { name: 'Тренировочные дни' }).getByRole('button')
  await expect(group).toHaveCount(1)
  await group.click()
  await expect(page.getByRole('list', { name: 'Тренировки по датам' }).getByRole('listitem')).toHaveCount(1)
  await noScroll(page)
  let requests = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/training-statistics') requests++
  })
  const back = page.getByRole('link', { name: '← Тренировки', exact: true })
  const launch = page.getByRole('link', { name: 'Статистика', exact: true })
  await page.getByRole('button', { name: '← Назад', exact: true }).click()
  await back.click()
  await page.evaluate(() => {
    function pauseIntro(event) {
      if (event.animationName !== 'training-orbit-enter') return
      const intro = event.target.getAnimations().find((animation) => animation.animationName === event.animationName)
      intro.pause()
      document.removeEventListener('animationstart', pauseIntro)
    }
    document.addEventListener('animationstart', pauseIntro)
  })
  await launch.click()
  await expect(total).toHaveText('1')
  const layer = page.locator('.training-orbit-layer')
  const introPaused = () => layer.evaluate((element) =>
    element.getAnimations().some((animation) => animation.animationName === 'training-orbit-enter' && animation.playState === 'paused'))
  await expect.poll(introPaused).toBe(true)
  await group.press('Enter')
  await expect(page.getByRole('list', { name: 'Тренировки по датам' })).toBeVisible()
  assert.equal(await introPaused(), true)
  await layer.evaluate((element) => {
    element.getAnimations().find((animation) => animation.animationName === 'training-orbit-enter').play()
  })
  await expect(page.locator('.training-stats-art')).not.toHaveAttribute('data-intro', 'true')
  await page.getByRole('button', { name: '← Назад', exact: true }).click()
  assert.equal(requests, 0)

  await back.click()
  await page.getByRole('button', { name: 'Всё время', exact: true }).click()
  await page.locator('.training-entry').click()
  const workout = page.locator('.entry-row').first()
  await workout.getByRole('button', { name: 'Изменить', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('link', { name: 'Тренировки', exact: true }).click()
  await launch.click()
  await expect(page.getByText('Сохранённых тренировок пока нет.')).toBeVisible()
  assert.equal(requests, 1)
})

await run((db, today) => {
  const base = db.prepare('SELECT owner, "programId" program, date FROM workouts LIMIT 1').get()
  const day = db.prepare('INSERT INTO program_template_days(id,"programId",name,"order",plan,hidden) VALUES(?,?,?,?,?,?)')
  const copy = db.prepare('INSERT INTO program_days(owner,"programId",id) VALUES(?,?,?)')
  const workout = db.prepare('INSERT INTO workouts(owner,id,date,"dayId","programId",note) VALUES(?,?,?,?,?,?)')
  for (let index = 1; index <= 30; index++) {
    const id = 'stats-day-' + index
    day.run(id, base.program, longTitle + index, 80 + index, '', 1)
    copy.run(base.owner, base.program, id)
    for (let n = 0; n < 240; n++) {
      const offset = n < 235 ? n * 12 : 235 * 12 + [0, 7, 8, 9, 65][n - 235]
      const date = new Date(Date.UTC(2018, 0, 1 + offset)).toISOString().slice(0, 10)
      workout.run(base.owner, globalThis.crypto.randomUUID(), date, id, base.program, '')
    }
  }
  return db.prepare('SELECT count(*) n FROM workouts WHERE date<=?').get(today).n
}, async (page, app, total) => {
  await themed(app, 'dark', 520, 520)
  await expect(page.getByTestId('training-total')).toHaveText(String(total).replace(/(?<=\d)(?=(\d{3})+$)/g, '\u00a0'))
  await noScroll(page)
  const nextGroup = page.getByRole('button', { name: 'Дальше: Группы тренировок' })
  await expect(nextGroup).toBeEnabled()
  await nextGroup.click()
  const groups = page.getByRole('group', { name: 'Тренировочные дни' })
  const stage = page.locator('.training-stats-stage')
  const overviewFrame = await stage.boundingBox()
  await groups.getByRole('button').first().click()
  assert.deepEqual(await stage.boundingBox(), overviewFrame)
  const marks = page.getByRole('list', { name: 'Тренировки по датам' })
  await expect(marks.getByRole('listitem')).toHaveCount(6)
  await expect.poll(() => marks.evaluate((list) => {
    const dot = list.querySelector('.training-timeline-dot').getBoundingClientRect()
    const axis = list.closest('.training-stats-art').querySelector('path.training-orbit-sector[d*="H"]')
    if (!axis) return false
    return Math.abs(dot.top + dot.height / 2 - axis.getBoundingClientRect().top) < 1
  })).toBe(true)
  const positions = await marks.locator('.training-timeline-dot').evaluateAll((dots) =>
    dots.map((dot) => dot.getBoundingClientRect().left))
  assert.ok(Math.abs((positions[2] - positions[1]) / (positions[3] - positions[2]) - 7) < 0.1)
  const labels = await marks.locator('time').evaluateAll((times) =>
    times.map((time) => ({ left: time.getBoundingClientRect().left, right: time.getBoundingClientRect().right })))
  assert.ok(labels.every((label, index) => index === 0 || labels[index - 1].right < label.left))
  await screenshot(page, 'clustered-dates-dark-minimum')
  const range = page.getByRole('button', { name: 'Дальше: Диапазоны тренировок' })
  await expect(range).toBeEnabled()
  await range.click()
  await noScroll(page)
})

console.log('Статистика Electron: подсчёт, легенда, вступление, симметрия, шкала по календарю, обе темы, 520 × 520, клавиатура, уменьшение движения, длинная история, кэш и обновление после изменения.')
