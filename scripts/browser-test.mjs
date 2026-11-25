import { chromium, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withStack } from './test-stack.mjs'
const output = mkdtempSync(join(tmpdir(), 'kultura-browser-'))
await withStack(async ({ origin, setup }) => {
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync(mac) ? mac : undefined),
  })
  const errors = [],
    password = randomUUID(),
    username = 'browser-owner'
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const p = await desktop.newPage()
  function monitor(page) {
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('net::ERR_FAILED'))
        errors.push(message.text())
    })
  }
  monitor(p)
  p.setDefaultTimeout(8000)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const link = (name) => p.getByRole('link', { name, exact: true })
  const field = (name) =>
    p.getByLabel(new RegExp('^' + name.replace(/[.*+?^{}()|[\]\\]/g, '\\$&') + '(?:\\s*\\*)?$'))
  const heading = (name) => p.getByRole('heading', { name, exact: true })
  async function fits(page) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  try {
    await p.goto(setup)
    await expect(heading('Регистрация владельца')).toBeVisible()
    await field('Логин').fill(username)
    await field('Пароль').fill(password)
    await button('Создать аккаунт').click()
    await expect(heading('Первый вход')).toBeVisible()
    await field('Имя').fill('Атлет')
    await field('Дата рождения').fill('1995-06-20')
    await field('Рост, см').fill('180')
    await field('Вес, кг').fill('85')
    await field('Пол').selectOption('male')
    await button('Сохранить').click()
    await expect(heading('Дневник')).toBeVisible()
    await expect(p).toHaveTitle('Культура')
    await fits(p)
    const toggle = p.getByRole('button', { name: /график веса/ })
    const chart = p.getByRole('slider', { name: 'Замеры веса по датам' })
    await expect(chart).toHaveCount(0)
    await toggle.click()
    await expect(chart).toHaveAttribute('aria-valuemax', '1')
    const snapshot = await (await p.request.get(origin + '/api/state')).json()
    const historical = new Date(snapshot.today)
    historical.setUTCDate(historical.getUTCDate() - 45)
    const earlier = historical.toISOString().slice(0, 10)
    const added = await p.request.post(origin + '/api/changes', {
      headers: { Origin: origin, 'X-Kultura-Request': '1' },
      data: {
        revision: snapshot.revision,
        requestId: randomUUID(),
        change: { kind: 'measurement', entry: { id: randomUUID(), date: earlier, values: { weight: 84.6 } } },
      },
    })
    expect(added.ok()).toBe(true)
    await p.reload()
    await toggle.click()
    await button('90 дней').click()
    await expect(chart).toHaveAttribute('aria-valuemax', '2')
    await chart.focus()
    await chart.press('Home')
    await expect(chart).toHaveAttribute('aria-valuetext', /84,6 кг/)
    await chart.press('ArrowRight')
    await expect(chart).toHaveAttribute('aria-valuetext', /85 кг/)
    await p.screenshot({ path: join(output, 'weight-desktop.png') })
    await toggle.click()
    await expect(chart).toHaveCount(0)
    await link('Тренировки').click()
    await link('Push / Pull / Legs').click()
    await p.getByRole('tab', { name: 'Pull', exact: true }).click()
    await expect(p.getByText(/Weighted Pull-Up - 10/)).toBeVisible()
    await button('Выбрать программу').click()
    await field('Дней в неделю').fill('3')
    await field('Длительность, мин').fill('75')
    await button('Сохранить').click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await link('Дневник').click()
    await button('Отметить тренировку').click()
    await field('День программы').selectOption('pull')
    await field('Заметка').fill('Тяжёлая тяга')
    await button('Сохранить').click()
    await expect(p.getByText('Тяжёлая тяга')).toBeVisible()
    await link('Тренировки').click()
    await link('Push / Pull / Legs').first().click()
    await p.getByRole('tab', { name: 'Pull', exact: true }).click()
    await button('Редактировать').click()
    await field('Текст или Markdown').fill('**Back**\nWeighted Pull-Up - 15 кг')
    await button('Сохранить').click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await expect(p.locator('.plan-text').getByText(/Weighted Pull-Up - 15 кг/)).toBeVisible()
    await link('Дневник').click()
    await link('План тренировки').click()
    await expect(p.getByText(/Weighted Pull-Up - 10/)).toBeVisible()
    await link('Дневник').click()
    await button('Добавить замер').click()
    await button('Обхваты').click()
    await field('Грудь, см').fill('100')
    await field('Бицепс, см').fill('36')
    await p.route(
      '**/api/changes',
      async (route) => {
        await route.fetch()
        await route.abort('failed')
      },
      { times: 1 },
    )
    await button('Сохранить').click()
    await expect(p.getByRole('alert')).toContainText('Нет связи')
    await expect(field('Грудь, см')).toHaveValue('100')
    await button('Сохранить').click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await p.getByText('Обхваты · 2', { exact: true }).click()
    await expect(p.getByText(/Грудь 100 см/)).toBeVisible()
    await p.screenshot({ path: join(output, 'desktop.png') })
    await link('Питание').click()
    await button('Набор').click()
    await field('Целевой вес, кг').fill('90')
    await button('Рассчитать ориентир').click()
    await button('Сохранить').click()
    await expect(p.getByText(/ккал · Б/)).toBeVisible()
    await link('Дневник').click()
    await link('Восстановление').click()
    await button('Добавить').click()
    await field('Название').fill('Прогулка вечером')
    await button('Сохранить').last().click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await field('Сон, ч').fill('8')
    await field('Прогулка вечером').check()
    await button('Сохранить').click()
    await p.waitForFunction(() => !document.querySelector('button[data-loading]'))
    await p.reload()
    await expect(field('Прогулка вечером')).toBeChecked()
    await link('Профиль').click()
    await button('Добавить рекорд').click()
    await field('Упражнение').fill('Leg Press')
    await field('Вес, кг').fill('225')
    await button('Сохранить').click()
    await expect(p.getByText('Leg Press', { exact: true })).toBeVisible()
    const downloadPromise = p.waitForEvent('download')
    await link('Скачать JSON').click()
    const download = await downloadPromise
    const file = join(output, 'history.json')
    await download.saveAs(file)
    await p.getByRole('button', { name: 'Изменить', exact: true }).click()
    await button('Удалить…').click()
    await expect(button('Отмена')).toBeFocused()
    await button('Удалить').click()
    await expect(p.getByText('Рекордов пока нет.')).toBeVisible()
    await p.locator('input[type=file]').setInputFiles(file)
    await button('Восстановить').click()
    await expect(p.getByText('Leg Press', { exact: true })).toBeVisible()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    const manifest = await (await p.request.get(origin + '/manifest.webmanifest')).json()
    expect(manifest.display).toBe('standalone')
    for (const icon of manifest.icons) expect((await p.request.get(origin + icon.src)).ok()).toBe(true)
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    })
    const m = await mobile.newPage()
    monitor(m)
    await m.goto(origin + '/')
    await m.getByRole('textbox', { name: /Логин/ }).fill(username)
    await m.locator('input[name=password]').fill(password)
    await m.getByRole('button', { name: 'Войти', exact: true }).click()
    await expect(m.getByText('Тяжёлая тяга')).toBeVisible()
    await fits(m)
    await m.screenshot({ path: join(output, 'mobile.png') })
    await m.getByRole('button', { name: /график веса/ }).tap()
    await m.getByRole('button', { name: 'Всё время', exact: true }).tap()
    const mobileChart = m.getByRole('slider', { name: 'Замеры веса по датам' })
    await expect(mobileChart).toHaveAttribute('aria-valuemax', '2')
    await mobileChart.tap({ position: { x: 45, y: 40 } })
    await expect(mobileChart).toHaveAttribute('aria-valuetext', /84,6 кг/)
    await fits(m)
    await m.screenshot({ path: join(output, 'weight-mobile.png') })
    await m.setViewportSize({ width: 320, height: 700 })
    await fits(m)
    await m.getByRole('button', { name: /график веса/ }).tap()
    await m.getByRole('link', { name: 'Прогресс', exact: true }).click()
    await m.getByLabel('Показатель').selectOption('biceps')
    await expect(m.getByText('36 см', { exact: true }).first()).toBeVisible()
    await m.setViewportSize({ width: 320, height: 700 })
    await fits(m)
    await m.getByRole('link', { name: 'Дневник', exact: true }).click()
    await m.getByRole('button', { name: 'Добавить замер' }).click()
    await m.getByRole('button', { name: 'Обхваты' }).click()
    await fits(m)
    await m.getByRole('button', { name: 'Закрыть', exact: true }).click()
    await m.getByRole('link', { name: 'Профиль', exact: true }).click()
    await m.getByRole('button', { name: 'Выйти' }).click()
    await expect(m.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible()
    expect(await p.locator('vite-error-overlay').count()).toBe(0)
    expect(errors).toEqual([])
    console.log(
      'Браузер: регистрация, дневник, версии, БЖУ, повтор после потери ответа, восстановление, профиль и вход со второго устройства. 1280, 390 и 320 px. Снимки: ' +
        output,
    )
  } catch (error) {
    console.error(await p.locator('body').innerText(), errors)
    await p.screenshot({ path: join(output, 'failure.png') })
    throw error
  } finally {
    await browser.close()
  }
})
