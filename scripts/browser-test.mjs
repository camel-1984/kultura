import { _electron, chromium, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { withStack } from './test-stack.mjs'
const output = mkdtempSync(join(tmpdir(), 'kultura-browser-'))
const native = process.argv.includes('--desktop')
const review = native && process.argv.includes('--review')
const viewport = { width: 1280, height: 900 }

async function withBrowser(test) {
  if (native) {
    const profile = mkdtempSync(join(tmpdir(), 'kultura-playwright-'))
    const executablePath = process.env.KULTURA_EXECUTABLE
    let app
    let passed = false
    const launch = async () => {
      const profileArg = '--user-data-dir=' + profile
      app = await _electron.launch({
        executablePath,
        args: executablePath ? [profileArg] : [resolve('dist-desktop'), profileArg],
      })
      const page = await app.firstWindow()
      await expect(page).toHaveTitle('Культура')
      const chrome = await app.evaluate(({ BrowserWindow }) => {
        const [window] = BrowserWindow.getAllWindows()
        return { title: window.getTitle(), topInset: window.getContentBounds().y - window.getBounds().y }
      })
      expect(chrome.title).toBe('')
      expect(chrome.topInset).toBeGreaterThan(0)
      await page.setViewportSize(viewport)
      return page
    }
    try {
      const page = await launch()
      await test({
        origin: 'kultura://diary', page,
        restart: async () => { await app.close(); return launch() },
        captureDownload: async () => {
          const target = join(profile, 'program.md')
          await app.evaluate(({ BrowserWindow }, path) => {
            BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_event, item) => {
              item.setSavePath(path)
            })
          }, target)
          return target
        },
      })
      passed = true
    } finally {
      try {
        await app?.close()
      } finally {
        if (review && passed) console.log('Тестовый профиль для просмотра: ' + profile)
        else await rm(profile, { recursive: true, force: true })
      }
    }
    return
  }
  await withStack(async ({ origin, setup }) => {
    const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || (existsSync(mac) ? mac : undefined),
    })
    try {
      const context = await browser.newContext({ viewport })
      await test({ origin, setup, page: await context.newPage(), browser })
    } finally {
      await browser.close()
    }
  })
}

await withBrowser(async ({ origin, setup, page: p, browser, restart, captureDownload }) => {
  const errors = [], password = review ? 'kultura-review' : randomUUID(), username = 'browser-owner'
  const request = (path, data, page = p) => page.evaluate(async ({ path, data }) => {
    const response = await fetch(path, data === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Kultura-Request': '1' },
      body: JSON.stringify(data),
    })
    return { ok: response.ok, status: response.status, body: await response.json().catch(() => null) }
  }, { path, data })
  function monitor(page) {
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error' && !/net::ERR_FAILED|status of (?:401|409)/.test(message.text()))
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
  async function pauseState() {
    await p.evaluate(() => {
      const fetch = window.fetch
      let release
      const gate = new Promise((resolve) => { release = resolve })
      window.fetch = async (...args) => {
        if (String(args[0]).startsWith('/api/state?')) await gate
        return fetch(...args)
      }
      window.finishStateCheck = () => {
        window.fetch = fetch
        release()
        delete window.finishStateCheck
      }
    })
  }
  const resumeState = () => p.evaluate(() => window.finishStateCheck())
  async function fits(page) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  try {
    if (setup) await p.goto(setup)
    if (native) {
      expect((await request('/api/state')).status).toBe(401)
      expect((await request('/api/chronology?from=2022-04-18&to=2022-04-18')).status).toBe(401)
    }
    await expect(heading('Регистрация владельца')).toBeVisible()
    await field('Логин').fill(username)
    await field('Пароль').fill(password)
    await button('Создать аккаунт').click()
    await expect(heading('Первый вход')).toBeVisible()
    await field('Имя').fill('Атлет')
    const birth = field('Дата рождения')
    await expect(birth).toHaveAttribute('placeholder', 'дд/мм/гг')
    await birth.fill('31/02/95')
    await birth.press('Tab')
    const invalidDate = p.getByText('Введите существующую дату в формате дд/мм/гг.')
    await expect(invalidDate).toHaveCSS('color', 'rgb(164, 57, 50)')
    expect(await birth.evaluate((input) => {
      let invalidEvent
      input.addEventListener('invalid', (event) => { invalidEvent = event }, { once: true })
      return !input.checkValidity() && invalidEvent?.defaultPrevented
    })).toBe(true)
    await birth.clear()
    await birth.pressSequentially('200695')
    await expect(birth).toHaveValue('20/06/95')
    await birth.evaluate((input) => input.setSelectionRange(3, 3))
    await birth.press('Backspace')
    expect(await birth.evaluate((input) => input.selectionStart)).toBe(2)
    await birth.press('Delete')
    expect(await birth.evaluate((input) => input.selectionStart)).toBe(3)
    await expect(birth).toHaveValue('20/06/95')
    await field('Рост, см').fill('180')
    await field('Масса, кг').fill('85')
    await field('Пол').selectOption('male')
    await button('Сохранить').click()
    await expect(heading('Дневник')).toBeVisible()
    for (const label of ['Нет этапа', 'Нет программы', 'Нет тренировок']) {
      await expect(p.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(p).toHaveTitle('Культура')
    await expect(p.locator('.weight-card dd')).toHaveCSS('font-size', '28px')
    await expect(p.locator('.weight-card .summary-separator')).toHaveCSS('color', 'rgb(164, 57, 50)')
    await expect(p.locator('.journal-overview')).toHaveCSS('margin-bottom', '13.6px')
    await fits(p)
    const toggle = p.getByRole('button', { name: /график массы/ })
    const chart = p.getByRole('slider', { name: 'Замеры массы по датам' })
    await expect(chart).toHaveCount(0)
    await toggle.click()
    await expect(chart).toHaveAttribute('aria-valuemax', '1')
    await expect(p.locator('.weight-reading')).toHaveCount(0)
    await expect(p.locator('link[rel=icon]')).toHaveAttribute('href', '/icon-32.png')
    expect((await request('/icon-32.png')).ok).toBe(true)
    const { body: snapshot } = await request('/api/state')
    const historical = new Date(snapshot.today)
    historical.setUTCDate(historical.getUTCDate() - 45)
    const earlier = historical.toISOString().slice(0, 10)
    const historicalChange = {
      revision: snapshot.revision,
      requestId: randomUUID(),
      change: { kind: 'measurement', entry: { id: randomUUID(), date: earlier, values: { weight: 84.6 } } },
    }
    const added = await request('/api/changes', historicalChange)
    expect(added.ok).toBe(true)
    if (native) expect((await request('/api/changes', historicalChange)).body).toEqual(added.body)
    await p.reload()
    await toggle.click()
    await expect(button('7 дней')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('365 дней')).toBeVisible()
    await expect(chart).toHaveAttribute('aria-valuemax', '1')
    await button('90 дней').click()
    await expect(chart).toHaveAttribute('aria-valuemax', '2')
    await expect(chart.locator('.weight-dot')).toHaveCount(2)
    await expect(chart.locator('.chart-axis')).toHaveCount(1)
    await expect(chart.locator('path.chart-line')).toHaveAttribute('d', / C /)
    await expect(chart.locator('.weight-dot').first()).toHaveCSS('stroke', 'rgb(164, 57, 50)')
    await expect(chart.locator('.weight-dot').last()).toHaveCSS('stroke', 'rgb(164, 57, 50)')
    await p.locator('#weight-history').evaluate((panel) =>
      Promise.all(panel.getAnimations().map((animation) => animation.finished)),
    )
    await chart.focus()
    await chart.press('Home')
    await expect(chart).toHaveAttribute('aria-valuetext', /84,6 кг/)
    await chart.press('ArrowRight')
    await expect(chart).toHaveAttribute('aria-valuetext', /85 кг/)
    await p.screenshot({ path: join(output, 'weight-desktop.png') })
    await toggle.click()
    await expect(chart).toHaveCount(0)
    await expect(button('Отметить тренировку')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(button('Добавить замер')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(link('Прогресс')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(link('Восстановление')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await button('Отметить тренировку').click()
    await expect(p.getByRole('dialog').locator('.mantine-Modal-body')).toHaveCSS('padding-top', '10px')
    await expect(p.getByText('На эту дату программа не выбрана.')).toBeVisible()
    await expect(button('Сохранить')).toBeDisabled()
    await button('Закрыть').click()
    await link('Тренировки').click()
    await expect(heading('История программ')).toHaveCSS('color', 'rgb(164, 57, 50)')
    await link('Full Body').click()
    await p.setViewportSize({ width: 320, height: 700 })
    const fullBodyDay = button('Редактировать: Full Body A')
    expect(await fullBodyDay.textContent()).toBe('Full\u00a0Body\u00a0A')
    await fullBodyDay.click()
    const fullBodyEditor = p.getByRole('dialog', { name: 'Full Body A' })
    await expect(fullBodyEditor).toBeVisible()
    expect(await fullBodyEditor.locator('.mantine-Modal-title').textContent()).toBe('Full\u00a0Body\u00a0A')
    await button('Закрыть').click()
    await fits(p)
    await p.setViewportSize({ width: 1280, height: 900 })
    await link('Тренировки').click()
    await link('Push / Pull / Legs').click()
    await expect(p.getByRole('tab')).toHaveCount(0)
    const dayCards = p.getByRole('region', { name: 'Дни программы' }).getByRole('article')
    await expect(dayCards).toHaveCount(3)
    for (const name of ['Push', 'Pull', 'Legs']) {
      await expect(button('Редактировать: ' + name)).toBeVisible()
    }
    const [push, pull, legs] = await Promise.all((await dayCards.all()).map((card) => card.boundingBox()))
    expect(push.y).toBe(pull.y)
    expect(pull.y).toBe(legs.y)
    await p.setViewportSize({ width: 320, height: 700 })
    await fits(p)
    await p.setViewportSize({ width: 1280, height: 900 })
    await expect(p.getByText(/Weighted Pull-Up - 10/)).toBeVisible()
    await button('Утвердить программу').click()
    await field('Дней в неделю').fill('3')
    await field('Длительность, мин').fill('75')
    await button('Сохранить').click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await link('Дневник').click()
    await button('Отметить тренировку').click()
    await field('Дата').fill('01/01/20')
    await expect(field('День программы')).toHaveCount(0)
    await expect(button('Сохранить')).toBeDisabled()
    const diaryDate = snapshot.today.split('-').reverse()
    diaryDate[2] = diaryDate[2].slice(2)
    await field('Дата').fill(diaryDate.join(''))
    await field('Дата').press('Tab')
    await expect(field('Дата')).toHaveValue(diaryDate.join('/'))
    await expect(field('Оценка')).toBeVisible()
    expect(await field('День программы').locator('option').allTextContents())
      .toEqual(['Выберите день', 'Push', 'Pull', 'Legs'])
    await field('День программы').selectOption('pull')
    await field('Заметка').fill('Тяжёлая тяга')
    await button('Сохранить').click()
    await expect(p.getByText('Тяжёлая тяга')).toBeVisible()
    const history = p.locator('section').filter({ has: heading('История месяца') })
    await expect(heading('История месяца')).toHaveCSS('color', 'rgb(164, 57, 50)')
    await expect(history.locator('time').first()).toBeVisible()
    await expect(history.getByRole('link')).toHaveCount(0)
    await link('Тренировки').click()
    await link('Push / Pull / Legs').first().click()
    const pullText = p.locator('.plan-text').getByText(/Weighted Pull-Up - 10/)
    await expect(pullText).toBeVisible()
    const pullCard = dayCards.nth(1)
    await pullCard.click({ position: { x: 24, y: 100 } })
    await expect(p.getByRole('dialog', { name: 'Pull' })).toBeVisible()
    await expect(p.getByText('Предпросмотр')).toHaveCount(0)
    await field('Текст или Markdown').fill('**Back**\nWeighted Pull-Up - 15 кг')
    await button('Сохранить').click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await expect(p.locator('.plan-text').getByText(/Weighted Pull-Up - 15 кг/)).toBeVisible()
    await expect(button('Редактировать: Пояснения')).toHaveCount(0)
    await expect(button('Утвердить программу')).toBeDisabled()
    await button('Полная программа').click()
    const exportText = await field('Текст программы').inputValue()
    expect(exportText).toContain('**gym**')
    expect(exportText).toContain('Weighted Pull-Up - 15 кг')
    expect(exportText).toContain('Leg Press')
    await expect(button('Скопировать')).toBeVisible()
    if (native) {
      const path = await captureDownload()
      await button('Скачать .md').click()
      await expect.poll(() => readFile(path, 'utf8').catch(() => '')).toBe(exportText)
    } else {
      const file = p.waitForEvent('download')
      await button('Скачать .md').click()
      expect((await file).suggestedFilename()).toBe('ppl.md')
    }
    await button('Закрыть').click()
    await p.getByText(/История версий/).click()
    await button('Версия 1').click()
    await expect(p.getByText(/Weighted Pull-Up - 10/)).toBeVisible()
    await expect(button('Редактировать: Pull')).toHaveCount(0)
    await button('Восстановить версию').click()
    await expect(p.getByText(/Weighted Pull-Up - 10/)).toBeVisible()
    await expect(button('Редактировать: Pull')).toBeVisible()
    await p.getByText(/История версий/).click()
    await button('Удалить версию 3').click()
    await expect(p.getByText(/Weighted Pull-Up - 15/)).toBeVisible()
    await link('Дневник').click()
    await expect(link('План тренировки')).toHaveCount(0)
    await button('Добавить замер').click()
    await button('Обхваты').click()
    await field('Плечи, см').fill('115')
    await field('Грудь, см').fill('100')
    await field('Бицепс, см').fill('36')
    await field('Заметка').fill('Утренний замер')
    if (!native) {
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
    }
    await button('Сохранить').click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    const girth = button('Обхваты · 3')
    const editGirth = p.locator('.measure-row').filter({ has: girth }).getByRole('button', { name: 'Изменить' })
    const editY = (await editGirth.boundingBox()).y
    await girth.click()
    await expect(girth).toHaveAttribute('aria-expanded', 'true')
    await expect(p.getByText(/Плечи 115 см · Грудь 100 см/)).toBeVisible()
    expect((await editGirth.boundingBox()).y).toBe(editY)
    await expect(history.locator('strong')).toContainText('Обхваты')
    await expect(p.getByText('Утренний замер')).toBeVisible()
    await p.screenshot({ path: join(output, 'desktop.png') })
    await pauseState()
    await link('Питание').click()
    await expect(heading('История этапов')).toHaveCSS('color', 'rgb(164, 57, 50)')
    const nutrition = p.getByRole('region', { name: 'Календарь', exact: true })
    const nutritionPeriods = nutrition.getByRole('group', { name: 'Период календаря' })
    const nutritionDates = nutrition.getByRole('group', { name: 'Дни выполнения плана' }).getByRole('button')
    const nutritionToday = nutrition.locator('[aria-current=date]')
    await expect(nutritionPeriods.getByRole('button', { name: '7 дней', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(nutritionDates).toHaveCount(7)
    await expect(nutritionToday).toBeDisabled()
    const weekBounds = await nutritionDates.first().boundingBox()
    await resumeState()
    await expect(nutritionToday).toBeEnabled()
    expect(await nutritionDates.first().boundingBox()).toEqual(weekBounds)
    await expect(nutrition.locator('.nutrition-days')).toHaveCSS('animation-name', 'none')
    await expect(nutritionToday.locator('.nutrition-mark')).toBeEmpty()
    await expect(nutritionToday.locator('.nutrition-short-date')).toHaveText(/^\d{2}\.\d{2}$/)
    await expect(nutrition.locator('.nutrition-short-date')).toHaveCount(7)
    await expect(nutrition.locator('.nutrition-weekday')).toHaveCount(7)
    for (const days of [30, 90, 365]) {
      await nutritionPeriods.getByRole('button', { name: days + ' дней', exact: true }).click()
      await expect(nutritionDates).toHaveCount(days)
      if (days === 90) {
        await expect(nutrition.locator('.nutrition-quarter-row')).toHaveCount(3)
        await expect(nutrition.locator('.nutrition-quarter-row').first().getByRole('button')).toHaveCount(30)
      }
    }
    await expect(nutrition.locator('.nutrition-week-axis').first()).toHaveText('пнвтсрчтптсбвс')
    await expect(nutrition.locator('.nutrition-month').first()).toBeVisible()
    await nutritionDates.nth(3).hover()
    await expect(nutrition.locator('.nutrition-reading')).toHaveAttribute('datetime',
      await nutritionDates.nth(3).getAttribute('data-date'))
    await nutritionPeriods.getByRole('button', { name: 'Всё время' }).click()
    await expect(nutritionToday).toBeVisible()
    await nutritionPeriods.getByRole('button', { name: '7 дней', exact: true }).click()
    expect(new Set(await nutrition.locator('.nutrition-weekday').allTextContents()).size).toBe(7)
    await expect(nutritionToday.locator('.nutrition-short-date')).toHaveText(/^\d{2}\.\d{2}$/)
    await expect(nutritionToday).toHaveAttribute('aria-pressed', 'false')
    await nutritionToday.press('ArrowLeft')
    await expect(nutritionDates.nth(5)).toBeFocused()
    const nutritionSaved = () => p.waitForResponse((response) =>
      response.url().includes('/api/changes') && response.request().method() === 'POST' && response.ok())
    await Promise.all([nutritionSaved(), nutritionToday.click()])
    await p.reload()
    await expect(nutritionToday).toHaveAttribute('aria-pressed', 'true')
    await expect(nutritionToday.locator('.nutrition-mark')).toHaveCSS('background-color', 'rgb(35, 69, 118)')
    await Promise.all([nutritionSaved(), nutritionToday.click()])
    await p.reload()
    await expect(nutritionToday).toHaveAttribute('aria-pressed', 'false')
    await expect(button('Maintenance')).toBeVisible()
    await expect(button('Cut')).toBeVisible()
    await button('Bulk').click()
    await field('Целевая масса, кг').fill('90')
    await expect(button('Рассчитать ориентир')).toHaveCount(0)
    await expect(field('Желаемая дата')).toHaveAttribute('required', '')
    await expect(p.getByRole('dialog').locator('label', { hasText: 'Желаемая дата' }).locator('span'))
      .toHaveCSS('color', 'rgb(164, 57, 50)')
    await field('Желаемая дата').fill('01/01/20')
    const weeklyRate = field('Темп изменения, кг/нед.')
    await expect(weeklyRate).toHaveAttribute('required', '')
    await weeklyRate.fill('0,3')
    await field('Энергия, ккал').fill('2500')
    await field('Белки, г').fill('150')
    await field('Жиры, г').fill('75')
    await field('Углеводы, г').fill('300')
    await button('Сохранить').click()
    const dateError = p.getByRole('alert')
    await expect(dateError).toContainText('Желаемая дата должна быть не раньше начала этапа.')
    await expect(dateError).toHaveCSS('color', 'rgb(164, 57, 50)')
    await expect(dateError).toHaveCSS('border-top-width', '0px')
    await field('Желаемая дата').fill(snapshot.today.split('-').reverse().join('/'))
    await button('Сохранить').click()
    await expect(p.getByText(/ккал · Б/)).toBeVisible()
    await expect(p.getByText(/0,3 кг\/нед/)).toBeVisible()
    await link('Дневник').click()
    await expect(link('Восстановление')).toBeVisible()
    await pauseState()
    await link('Восстановление').click()
    await expect(p.getByRole('status', { name: 'Загрузка восстановления' })).toBeVisible()
    await resumeState()
    await expect(button('Сегодня')).toHaveCount(0)
    const todayCell = p.locator('.calendar-day[aria-current=date]')
    await expect(todayCell).not.toHaveAttribute('aria-label', /есть записи/)
    await expect(todayCell.locator('.calendar-today')).toHaveCSS('background-color', 'rgb(164, 57, 50)')
    await expect(heading('Добавки')).toHaveCSS('color', 'rgb(164, 57, 50)')
    await button('Добавить').click()
    await field('Название').fill('Креатин')
    const supplementDialog = p.getByRole('dialog')
    await expect(supplementDialog.getByLabel(/Дата начала/)).toHaveAttribute('required', '')
    await expect(supplementDialog.getByLabel('Дата окончания')).toHaveValue('')
    await button('Сохранить').last().click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await expect(p.getByText(/по настоящее время/)).toBeVisible()
    await expect(field('Креатин')).toBeChecked()
    await field('Креатин').uncheck()
    await expect(field('Креатин')).toBeEnabled()
    await p.reload()
    await expect(field('Креатин')).not.toBeChecked()
    await field('Креатин').check()
    await expect(field('Креатин')).toBeEnabled()
    await field('Сон, ч').fill('8')
    await field('Шаги, шт').fill('9500')
    await button('Сохранить').click()
    await p.waitForFunction(() => !document.querySelector('button[data-loading]'))
    await p.reload()
    await expect(field('Креатин')).toBeChecked()
    await expect(field('Шаги, шт')).toHaveValue('9500')
    await expect(heading('Динамика сна и шагов')).toBeVisible()
    const sleepGraph = p.getByRole('slider', { name: 'Сон', exact: true })
    await expect(sleepGraph).toHaveAttribute('aria-valuemax', '1')
    await expect(sleepGraph.locator('.chart-line')).toHaveCount(1)
    await expect(sleepGraph.locator('.chart-axis')).toHaveCount(1)
    await sleepGraph.click()
    await expect(sleepGraph).toHaveCSS('outline-style', 'none')
    await sleepGraph.press('Home')
    await expect(sleepGraph.locator('.chart-point[data-active="true"]')).toHaveCSS('fill', 'rgb(35, 69, 118)')
    await button('Медиана за месяц').click()
    await expect(button('Медиана за месяц')).toHaveAttribute('aria-pressed', 'true')
    const stepsBars = p.getByRole('group', { name: 'Шаги', exact: true }).getByRole('button')
    await expect(stepsBars).toHaveCount(1)
    await stepsBars.click()
    await expect(stepsBars).toHaveCSS('outline-style', 'none')
    const { body: activeRecovery } = await request('/api/state')
    const tomorrow = new Date(activeRecovery.today)
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    const futureDate = tomorrow.toISOString().slice(0, 10)
    await p.goto(origin + '/recovery?date=' + futureDate)
    await expect(heading('Восстановление')).toBeVisible()
    await expect(field('Креатин')).toHaveCount(0)
    const past = new Date(activeRecovery.today)
    past.setUTCDate(past.getUTCDate() - 2)
    const recoveryOnly = past.toISOString().slice(0, 10)
    expect((await request('/api/changes', {
      revision: activeRecovery.revision,
      requestId: randomUUID(),
      change: { kind: 'recovery', entry: { date: recoveryOnly, sleep: 7, steps: null, note: '' } },
    })).ok).toBe(true)
    await p.goto(origin + '/?date=' + recoveryOnly)
    await expect(p.getByText('В эту дату записей нет.')).toBeVisible()
    await expect(link('Восстановление')).toHaveCount(1)
    await expect(p.locator(`.calendar-day:has(time[datetime="${recoveryOnly}"])`)).not.toHaveAttribute('aria-label', /есть записи/)
    await p.goto(origin + '/recovery?date=' + activeRecovery.today)
    await expect(field('Креатин')).toBeChecked()
    await button('Изменить').click()
    await field('В архив с сегодняшней датой').check()
    await supplementDialog.getByRole('button', { name: 'Сохранить' }).click()
    await p.getByText('Архив · 1').click()
    const archive = p.locator('details').filter({ hasText: 'Архив · 1' })
    await expect(archive.getByText('Креатин')).toBeVisible()
    const { body: recoveryState } = await request('/api/state')
    expect(recoveryState.habits.find((h) => h.name === 'Креатин').end).toBe(recoveryState.today)
    await expect(field('Креатин')).toBeChecked()
    await p.goto(origin + '/recovery?date=' + futureDate)
    await expect(heading('Восстановление')).toBeVisible()
    await expect(field('Креатин')).toHaveCount(0)
    await button('Добавить').click()
    await field('Название').fill('Цинк')
    await field('Дата начала').fill('01/01/20')
    await field('Дата окончания').fill('02/01/20')
    await supplementDialog.getByRole('button', { name: 'Сохранить' }).click()
    await p.getByText('Архив · 2').click()
    const archivedZinc = p.locator('li').filter({ hasText: 'Цинк' })
    await archivedZinc.getByRole('button', { name: 'Изменить' }).click()
    await supplementDialog.getByRole('button', { name: 'Удалить' }).click()
    await expect(p.getByText('Архив · 1')).toBeVisible()
    await pauseState()
    await link('Профиль').click()
    await expect(p.getByRole('status', { name: 'Загрузка профиля' })).toBeVisible()
    await resumeState()
    await expect(heading('История рекордов')).toHaveCSS('color', 'rgb(164, 57, 50)')
    const chronology = p.getByRole('region', { name: 'Хронология', exact: true })
    const dateRail = chronology.getByRole('slider', { name: 'Шкала дат' })
    const selectedDay = chronology.locator('.chronology-selection > div > time')
    await expect(dateRail).toBeVisible()
    await expect(dateRail.locator('.chronology-mass-point').first()).toHaveCSS('fill', 'rgb(251, 250, 245)')
    const anchorRatio = await dateRail.evaluate((rail) => {
      const bounds = rail.getBoundingClientRect()
      const tick = rail.querySelector('.chronology-tick[data-selected="true"]').getBoundingClientRect()
      return (tick.left + tick.width / 2 - bounds.left) / bounds.width
    })
    expect(anchorRatio).toBeCloseTo(2 / 3, 2)
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await expect(chronology.getByRole('article')).toHaveCount(8)
    expect(await chronology.getByRole('article').getByRole('heading').allTextContents()).toEqual([
      'Тренировки', 'Замеры', 'Питание', 'Восстановление', 'Добавки', 'За 7 дней',
      'Медианы за 30 дней', 'Тренд массы за 30 дней',
    ])
    await expect(chronology.getByText('Тяжёлая тяга', { exact: true })).toBeVisible()
    await expect(chronology.getByText('Утренний замер', { exact: true })).toBeVisible()
    await expect(chronology.getByText(/Цель этапа/)).toBeVisible()
    await expect(chronology.getByText('Креатин', { exact: true })).toBeVisible()
    await expect(chronology.getByText('Сон', { exact: true })).toBeVisible()
    await expect(chronology.getByText(/9\s500 шт\./)).toBeVisible()
    await expect(chronology.getByText('По курсу', { exact: true })).toHaveCount(0)

    const { body: profileState } = await request('/api/state')
    const oldDate = '2022-04-18'
    const addChronologyEntry = (change, revision) => request('/api/changes', {
      revision, requestId: randomUUID(), change,
    })
    const oldMeasure = await addChronologyEntry({
      kind: 'measurement', entry: { id: randomUUID(), date: oldDate, values: { weight: 82 }, note: 'Первый замер' },
    }, profileState.revision)
    expect(oldMeasure.ok).toBe(true)
    const nutritionMark = await addChronologyEntry({
      kind: 'nutrition-day', date: snapshot.today, completed: true,
    }, oldMeasure.body.revision)
    expect(nutritionMark.ok).toBe(true)
    expect((await addChronologyEntry({
      kind: 'nutrition-day', date: recoveryOnly, completed: true,
    }, nutritionMark.body.revision)).ok).toBe(true)
    await p.reload()
    await expect(chronology.locator('.chronology-complete')).toContainText('План выполнен')
    await expect(chronology.getByRole('heading', { name: 'За 7 дней' })).toBeVisible()
    await expect(chronology.locator('.chronology-nutrition-mark')).toHaveCount(2)
    expect(await chronology.locator('.chronology-tick').count()).toBeLessThan(45)
    await chronology.getByRole('button', { name: 'Недели', exact: true }).click()
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await chronology.getByRole('button', { name: 'Месяцы', exact: true }).click()
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await expect(chronology.getByRole('group', { name: 'Даты с записями' })).toBeVisible()
    const previousMonth = dateRail.locator(`.chronology-tick[data-date="${earlier.slice(0, 7)}-01"]`)
    const previousSlot = await previousMonth.getAttribute('data-slot')
    const point = dateRail.locator(`.chronology-mass-point[data-slot-index="${previousSlot}"]`)
    const stageLine = dateRail.locator('.chronology-period-line[data-kind="stage"]')
    const stageMarker = stageLine.locator(`[data-period-start="${snapshot.today}"] path`)
    await dateRail.scrollIntoViewIfNeeded()
    await expect(stageLine.locator('.chronology-period-span')).toHaveCSS('stroke', 'rgb(164, 57, 50)')
    const pointBox = await point.boundingBox()
    await p.mouse.click(pointBox.x + pointBox.width / 2, pointBox.y + pointBox.height / 2)
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await previousMonth.click()
    await expect(selectedDay).toHaveAttribute('datetime', earlier.slice(0, 7) + '-01')
    const markerBox = await stageMarker.boundingBox()
    await p.mouse.click(markerBox.x + markerBox.width / 2, markerBox.y + markerBox.height / 2)
    await expect(selectedDay).toHaveAttribute('datetime', earlier.slice(0, 7) + '-01')
    const priorLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })
      .format(new Date(earlier))
    await chronology.getByRole('group', { name: 'Даты с записями' })
      .getByRole('button', { name: priorLabel, exact: true }).click()
    await expect(selectedDay).toHaveAttribute('datetime', earlier)
    await expect(chronology.getByText('84,6 кг', { exact: true }).last()).toBeVisible()
    await dateRail.press('Home')
    await expect(selectedDay).toHaveAttribute('datetime', oldDate)
    await expect(chronology.getByText('Первый замер', { exact: true })).toBeVisible()
    await expect(chronology.getByRole('article')).toHaveCount(8)
    await expect(chronology.getByText('Мало записей сна и шагов', { exact: true })).toBeVisible()
    await expect(chronology.getByText('Тяжёлая тяга', { exact: true })).toHaveCount(0)
    await dateRail.press('End')
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await chronology.getByRole('button', { name: 'Дни', exact: true }).click()
    const railBox = await dateRail.boundingBox()
    const railX = railBox.x + railBox.width * 2 / 3
    const railY = railBox.y + 60
    const currentOffset = await dateRail.evaluate((rail) => rail.scrollLeft)
    await p.mouse.move(railX, railY)
    await p.mouse.wheel(-147, 0)
    await p.mouse.down()
    await p.mouse.move(railX + 150, railY, { steps: 8 })
    await p.mouse.up()
    expect(await dateRail.evaluate((rail) => rail.scrollLeft)).toBe(currentOffset)
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await dateRail.locator(`.chronology-tick[data-date="${recoveryOnly}"]`).click()
    await expect(selectedDay).toHaveAttribute('datetime', recoveryOnly)
    await expect.poll(() => dateRail.evaluate((rail) => rail.scrollLeft % 66)).toBe(0)
    await expect(chronology.getByText('7 ч', { exact: true })).toBeVisible()
    await chronology.getByRole('button', { name: 'К дате' }).click()
    const jump = chronology.getByRole('textbox', { name: 'Перейти к дате' })
    await expect(jump).toBeFocused()
    await jump.fill('180422')
    await jump.press('Enter')
    await expect(selectedDay).toHaveAttribute('datetime', oldDate)
    await expect(chronology.getByText('82 кг', { exact: true }).last()).toBeVisible()
    await chronology.getByRole('button', { name: 'Сегодня', exact: true }).click()
    await expect(selectedDay).toHaveAttribute('datetime', snapshot.today)
    await expect(chronology.getByText('Barbell Bench Press', { exact: true })).toHaveCount(0)
    const ago = (days) => new Date(Date.parse(snapshot.today) - days * 86_400_000).toISOString().slice(0, 10)
    const statsChanges = [
      ...[[30, 90], [29, 80], [22, 81], [15, 120], [14, 85], [8, 86]].map(([days, weight]) => ({
        kind: 'measurement', entry: { id: randomUUID(), date: ago(days), values: { weight } },
      })),
      ...[[7, 6, 5000], [4, 9, 11500]].map(([days, sleep, steps]) => ({
        kind: 'recovery', entry: { date: ago(days), sleep, steps, note: '' },
      })),
    ]
    let { revision } = (await request('/api/state')).body
    for (const change of statsChanges) {
      const result = await addChronologyEntry(change, revision)
      expect(result.ok).toBe(true)
      revision = result.body.revision
    }
    const stats = await request(`/api/chronology?from=${snapshot.today}&to=${snapshot.today}`)
    expect(stats.body.insights[snapshot.today]).toEqual({
      sleepMedian: 7.5, stepsMedian: 9500, mass: { median: 85, change: 4 },
    })
    expect(stats.body.recovery.map(({ date }) => date)).toEqual([snapshot.today])
    expect(stats.body.measurements.every(({ date }) => date === snapshot.today)).toBe(true)
    await p.reload()
    await expect(chronology.getByRole('heading', { name: 'Медианы за 30 дней' })).toBeVisible()
    await expect(chronology.getByText('7 ч 30 мин', { exact: true })).toBeVisible()
    await expect(chronology.getByRole('heading', { name: 'Тренд массы за 30 дней' })).toBeVisible()
    await expect(chronology.getByText('+4 кг', { exact: true })).toBeVisible()
    await chronology.screenshot({ path: join(output, 'chronology.png') })
    await expect(p.locator('.summary dd').first()).toHaveCSS('font-size', '28px')
    await p.setViewportSize({ width: 320, height: 700 })
    await expect(p.locator('.summary dd').first()).toHaveCSS('font-size', '22px')
    await fits(p)
    await p.setViewportSize({ width: 1280, height: 900 })
    await heading('Профиль').scrollIntoViewIfNeeded()
    const recordButton = await button('Добавить рекорд').boundingBox()
    const logoutButton = await button('Выйти').boundingBox()
    expect(recordButton.y).toBe(logoutButton.y)
    expect(recordButton.x + recordButton.width).toBeLessThan(logoutButton.x)
    await button('Добавить рекорд').click()
    const recordDialog = p.getByRole('dialog')
    await expect.poll(async () => Math.round((await recordDialog.boundingBox()).y)).toBe(
      Math.round(recordButton.y + recordButton.height + 8),
    )
    await expect(p.locator('.mantine-Modal-overlay')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.24)')
    await field('Упражнение').selectOption('Barbell Bench Press')
    await field('Повторения').fill('2')
    await field('Масса, кг').fill('225')
    await button('Сохранить').click()
    await expect(p.getByText('Barbell Bench Press', { exact: true })).toBeVisible()
    await expect(chronology.getByText('Barbell Bench Press', { exact: true })).toHaveCount(0)
    await expect(p.getByText('Зарегистрирован')).toBeVisible()
    await expect(p.getByText('@' + username)).toHaveCount(0)
    await expect(link('Изменить профиль')).toHaveCount(0)
    await expect(p.getByText('Резервная копия')).toHaveCount(0)
    await p.getByRole('button', { name: 'Изменить', exact: true }).click()
    await expect(button('Удалить')).toHaveCSS('color', 'rgb(255, 255, 255)')
    await expect(button('Удалить')).toHaveCSS('border-top-color', 'rgb(143, 48, 42)')
    await button('Удалить').click()
    await expect(p.getByText('Рекордов пока нет.')).toBeVisible()
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await link('Дневник').click()
    await link('Прогресс').click()
    await expect(heading('Замеры')).toHaveCSS('color', 'rgb(164, 57, 50)')
    await field('Начало').fill('01/01/20')
    await field('Начало').press('Enter')
    await expect(p).toHaveURL(/[?&]from=2020-01-01/)
    await expect(field('Начало')).toHaveValue('01/01/20')
    const { body: manifest } = await request('/manifest.webmanifest')
    expect(manifest.display).toBe('standalone')
    for (const icon of manifest.icons) expect((await request(icon.src)).ok).toBe(true)
    if (native) {
      const { body: before } = await request('/api/state')
      expect(before.workouts[0].versionId).toBeTruthy()
      expect((await request('/api/register', { username, password })).status).toBe(409)
      expect(errors).toEqual([])
      const reopened = await restart()
      monitor(reopened)
      await expect(reopened.getByRole('heading', { name: 'Дневник', exact: true })).toBeVisible()
      await expect(reopened.getByText('Тяжёлая тяга', { exact: true })).toBeVisible()
      const { body: after } = await request('/api/state', undefined, reopened)
      expect(after).toEqual(before)
      await reopened.getByRole('link', { name: 'Тренировки', exact: true }).click()
      await reopened.getByRole('link', { name: 'Push / Pull / Legs', exact: true }).first().click()
      await expect(reopened.locator('.plan-text').getByText(/Weighted Pull-Up - 15 кг/)).toBeVisible()
      await reopened.getByRole('link', { name: 'Профиль', exact: true }).click()
      await reopened.getByRole('button', { name: 'Выйти', exact: true }).click()
      const locked = await restart()
      monitor(locked)
      await expect(locked.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible()
      expect((await request('/api/state', undefined, locked)).status).toBe(401)
      await locked.getByLabel(/Логин/).fill(username)
      await locked.locator('input[name=password]').fill('wrong-password')
      await locked.getByRole('button', { name: 'Войти', exact: true }).click()
      await expect(locked.getByRole('alert')).toContainText('Проверьте логин и пароль.')
      await locked.locator('input[name=password]').fill(password)
      await locked.getByRole('button', { name: 'Войти', exact: true }).click()
      await expect(locked.getByRole('heading', { name: 'Дневник', exact: true })).toBeVisible()
      await expect(locked.getByText('Тяжёлая тяга', { exact: true })).toBeVisible()
      await locked.screenshot({ path: join(output, 'mac-reopened.png') })
      expect(errors).toEqual([])
      console.log('macOS: регистрация, дневник, программы, питание, замеры, добавки, профиль и два перезапуска. Снимки: ' + output)
      return
    }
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
    await m.getByRole('button', { name: /график массы/ }).tap()
    await m.getByRole('button', { name: 'Всё время', exact: true }).tap()
    const mobileChart = m.getByRole('slider', { name: 'Замеры массы по датам' })
    const { body: historyPoints } = await request('/api/weight-history?to=' + snapshot.today, undefined, m)
    expect(historyPoints[0]).toEqual({ date: oldDate, weight: 82 })
    await expect(mobileChart).toHaveAttribute('aria-valuemax', String(historyPoints.length))
    await mobileChart.tap({ position: { x: 45, y: 40 } })
    await expect(mobileChart).toHaveAttribute('aria-valuetext', /82 кг/)
    await fits(m)
    await m.screenshot({ path: join(output, 'weight-mobile.png') })
    await m.setViewportSize({ width: 320, height: 700 })
    await expect(m.locator('.weight-card dd')).toHaveCSS('font-size', '22px')
    await fits(m)
    await m.getByRole('button', { name: /график массы/ }).tap()
    await m.getByRole('link', { name: 'Прогресс', exact: true }).click()
    await m.getByLabel('Показатель').selectOption('biceps')
    await expect(m.getByText('36 см', { exact: true }).first()).toBeVisible()
    await m.setViewportSize({ width: 320, height: 700 })
    await fits(m)
    await m.getByRole('link', { name: 'Дневник', exact: true }).click()
    await m.getByRole('button', { name: 'Добавить замер' }).click()
    const narrowDialog = await m.getByRole('dialog').boundingBox()
    expect(narrowDialog.x).toBeGreaterThanOrEqual(15)
    expect(narrowDialog.x + narrowDialog.width).toBeLessThanOrEqual(305)
    await m.getByRole('button', { name: 'Обхваты', exact: true }).click()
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
    if (!p.isClosed()) {
      console.error(await p.locator('body').innerText(), errors)
      await p.screenshot({ path: join(output, 'failure.png') })
    }
    throw error
  }
})
