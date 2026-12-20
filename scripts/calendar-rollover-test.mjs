import { _electron, expect } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createDemo } from './fixtures/demo.mjs'

const profile = await mkdtemp(join(tmpdir(), 'kultura-rollover-test-'))
const origin = 'kultura://diary'
const december = { before: '2026-12-31', after: '2027-01-01' }
const ordinary = { before: '2026-12-12', after: '2026-12-13' }
const shortDate = (date) => date.split('-').reverse().join('.')
const instant = (day) => Date.parse(day + 'T18:14:55Z')

let app
try {
  const decemberCount = createDemo(profile, db => {
    db.prepare("UPDATE profiles SET zone='Asia/Kathmandu'").run()
    return db.prepare("SELECT count(*) n FROM workouts WHERE date LIKE '2026-12-%'").get().n
  })

  app = await _electron.launch({ args: [resolve('dist-desktop'), '--kultura-test', '--user-data-dir=' + profile] })
  const page = await app.firstWindow()
  await app.evaluate(() => {
    const SystemDate = globalThis.Date
    globalThis.Date = class extends SystemDate {
      constructor(...args) {
        super(...(args.length ? args : [globalThis.calendarTestTime ?? SystemDate.now()]))
      }
      static now() {
        return globalThis.calendarTestTime ?? SystemDate.now()
      }
    }
  })
  await page.clock.install({ time: new Date(instant(ordinary.before) - 10_000) })
  await page.clock.pauseAt(new Date(instant(ordinary.before)))

  async function open(path, day) {
    const time = instant(day)
    await app.evaluate((_, value) => { globalThis.calendarTestTime = value }, time)
    await page.clock.setSystemTime(time)
    await page.goto(origin + path)
  }

  async function midnight(day) {
    await app.evaluate((_, value) => { globalThis.calendarTestTime = value }, instant(day) + 6_000)
    await page.clock.runFor(6_000)
  }

  const currentDate = () => page.locator('[aria-current="date"] time').first()
  const calendar = (day) => page.locator('.calendar-day').filter({ has: page.locator('time[datetime="' + day + '"]') })

  await open('/', december.before)
  await expect(currentDate()).toHaveAttribute('datetime', december.before)
  await page.getByRole('button', { name: 'Добавить замер' }).click()
  const editor = page.getByRole('dialog', { name: 'Добавить замер' })
  await editor.getByRole('textbox', { name: 'Заметка' }).fill('Черновик до полуночи')
  await midnight(december.before)
  await expect(currentDate()).toHaveAttribute('datetime', december.after)
  await expect(page.getByRole('spinbutton', { name: 'Год' })).toHaveValue('2027')
  await expect(editor.getByRole('textbox', { name: 'Дата', exact: true })).toHaveValue(shortDate(december.before))
  await expect(editor.getByRole('textbox', { name: 'Заметка' })).toHaveValue('Черновик до полуночи')

  await open('/?date=2026-12-10', ordinary.before)
  await expect(calendar(ordinary.after)).toBeDisabled()
  await expect(calendar(ordinary.after)).toHaveCSS('pointer-events', 'none')
  await expect(calendar('2026-12-10')).toHaveAttribute('aria-pressed', 'true')
  await midnight(ordinary.before)
  await expect(currentDate()).toHaveAttribute('datetime', ordinary.after)
  await expect(calendar('2026-12-10')).toHaveAttribute('aria-pressed', 'true')

  await open('/', december.before)
  await page.getByRole('link', { name: 'Восстановление', exact: true }).click()
  await expect(page).toHaveURL(origin + '/recovery')
  await expect(currentDate()).toHaveAttribute('datetime', december.before)
  await midnight(december.before)
  await expect(currentDate()).toHaveAttribute('datetime', december.after)
  await expect(calendar(december.after)).toHaveAttribute('aria-pressed', 'true')

  await open('/recovery', ordinary.before)
  await expect(currentDate()).toHaveAttribute('datetime', ordinary.before)
  await expect(calendar(ordinary.after)).toBeDisabled()
  const steps = page.getByRole('textbox', { name: 'Шаги, шт.' })
  await steps.fill('1234')
  await midnight(ordinary.before)
  await expect(currentDate()).toHaveAttribute('datetime', ordinary.after)
  await expect(calendar(ordinary.before)).toHaveAttribute('aria-pressed', 'true')
  await expect(calendar(ordinary.after)).toBeEnabled()
  await expect(steps).toHaveValue('1234')
  await page.locator('.recovery-day').getByRole('button', { name: 'Сохранить' }).click()
  await expect(calendar(ordinary.after)).toHaveAttribute('aria-pressed', 'true')
  await expect(steps).toHaveValue('')

  await open('/nutrition', december.before)
  const nutritionDay = page.locator('.nutrition-day[aria-current="date"]')
  await expect(nutritionDay).toHaveAttribute('data-date', december.before)
  await midnight(december.before)
  await expect(nutritionDay).toHaveAttribute('data-date', december.after)

  await open('/profile', december.before)
  const chronologyDate = page.locator('.chronology time[aria-live="polite"]')
  await expect(chronologyDate).toHaveAttribute('datetime', december.before)
  await expect.poll(async () => {
    await page.clock.runFor(50)
    return page.locator('.chronology-plot').evaluate(svg => {
      const labels = svg.querySelectorAll('.chronology-mass-value')
      const points = [...svg.querySelectorAll('.chronology-mass-point')]
      return points.length > 1 && labels.length === points.length && points.every((point, i) => {
        const label = labels[i].getBoundingClientRect()
        const dot = point.getBoundingClientRect()
        return Math.abs(label.x + label.width / 2 - dot.x - dot.width / 2) < 1
      })
    })
  }).toBe(true)
  await midnight(december.before)
  await expect(chronologyDate).toHaveAttribute('datetime', december.after)

  await open('/progress', december.before)
  const end = page.getByRole('textbox', { name: 'Конец', exact: true })
  await expect.poll(async () => {
    await page.clock.runFor(100)
    return end.count()
  }).toBe(1)
  await expect(end).toHaveValue(shortDate(december.before))
  await midnight(december.before)
  await expect(end).toHaveValue(shortDate(december.after))

  await open('/profile/notes', ordinary.before)
  const notes = page.getByRole('region', { name: 'Записи' })
  await notes.getByRole('button', { name: 'Открыть' }).click()
  const unlock = page.getByRole('dialog', { name: 'Записи' })
  await unlock.locator('input[name=password]').fill('123')
  await unlock.getByRole('button', { name: 'Открыть' }).click()
  await expect(notes.getByRole('button', { name: 'Выгрузить записи' })).toBeEnabled()
  await midnight(ordinary.before)
  await notes.getByRole('button', { name: 'Выгрузить записи' }).click()
  await expect(page.getByRole('dialog', { name: 'Выгрузить записи' }).getByRole('textbox', { name: 'Конец' }))
    .toHaveValue(shortDate(ordinary.after))

  await open('/programs/statistics', december.before)
  const currentMonth = page.locator('.training-overview-metrics > div').first()
  await expect.poll(async () => {
    await page.clock.runFor(100)
    return currentMonth.count()
  }).toBe(1)
  await expect(currentMonth).toContainText(/декабрь 2026/)
  await expect(currentMonth.locator('strong')).toHaveText(String(decemberCount))
  const legendEntry = page.locator('.training-stats-groups button').filter({ hasText: 'Arms & Shoulders' })
  const legendColor = () => legendEntry.evaluate((element) => element.style.getPropertyValue('--training-active'))
  const oldColor = await legendColor()
  expect(oldColor).toBeTruthy()
  await midnight(december.before)
  await expect(currentMonth).toContainText(/январь 2027/)
  await expect(currentMonth.locator('strong')).toHaveText('0')
  expect(await legendColor()).toBe(oldColor)

  const beforePalette = Date.parse(december.after + 'T10:14:55Z')
  await app.evaluate((_, value) => { globalThis.calendarTestTime = value }, beforePalette)
  await page.clock.setSystemTime(beforePalette)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.clock.runFor(4_000)
  expect(await legendColor()).toBe(oldColor)
  await app.evaluate((_, value) => { globalThis.calendarTestTime = value }, beforePalette + 6_000)
  await page.clock.runFor(2_000)
  await expect.poll(legendColor).not.toBe(oldColor)
  const newColor = await legendColor()
  await page.getByRole('link', { name: '← Тренировки' }).click()
  await page.getByRole('button', { name: '30 дней', exact: true }).click()
  const activityEntry = page.locator('.training-activity .training-entry').filter({ hasText: 'Arms & Shoulders' })
  await expect.poll(() => activityEntry.first().evaluate((el) => el.style.getPropertyValue('--training-activity-mark')))
    .toBe(newColor)

  await open('/profile', ordinary.before)
  await page.getByRole('button', { name: 'Выйти', exact: true }).click()
  await page.getByRole('textbox', { name: 'Логин' }).fill('123')
  await page.locator('input[name=password]').fill('123')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Профиль', exact: true })).toBeVisible()

  console.log('Смена суток Electron и смена палитры в 16:00 по часовому поясу профиля проверены.')
} finally {
  try {
    await app?.close()
  } finally {
    await rm(profile, { recursive: true, force: true })
  }
}
