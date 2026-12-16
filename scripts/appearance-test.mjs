import { _electron, expect } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

export async function checkAppearance() {
  const launcher = mkdtempSync(join(tmpdir(), 'kultura-appearance-launcher-'))
  const profile = mkdtempSync(join(tmpdir(), 'kultura-appearance-profile-'))
  let app
  writeFileSync(join(launcher, 'package.json'), JSON.stringify({ main: 'main.mjs' }))
  writeFileSync(join(launcher, 'main.mjs'), `
    import { app, nativeTheme } from 'electron'
    nativeTheme.themeSource = process.env.KULTURA_APPEARANCE_START
    const firstFrame = {}
    app.on('browser-window-created', (_, window) => {
      window.once('show', () => {
        firstFrame.firstBackground = window.getBackgroundColor()
        firstFrame.firstAppearance = window.webContents.executeJavaScript(
          "({ style: document.documentElement.dataset.kulturaAppearance, scheme: document.documentElement.dataset.mantineColorScheme, paper: getComputedStyle(document.body).backgroundColor })"
        )
      })
    })
    globalThis.kulturaFirstFrame = firstFrame
    await import(${JSON.stringify(pathToFileURL(resolve('dist-desktop/main.js')).href)})
  `)

  async function launch(scheme) {
    app = await _electron.launch({
      args: [launcher, '--user-data-dir=' + profile],
      env: { ...process.env, KULTURA_APPEARANCE_START: scheme },
    })
    return app.firstWindow()
  }
  async function setSystemTheme(scheme) {
    await app.evaluate(({ nativeTheme }, value) => new Promise((resolve) => {
      nativeTheme.once('updated', resolve)
      nativeTheme.themeSource = value
    }), scheme)
  }
  async function appearance(page, style) {
    await expect(page.locator('html')).toHaveAttribute('data-kultura-appearance', style)
    await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', style === 'classic' ? 'light' : 'dark')
  }
  async function firstFrame(style) {
    await expect.poll(() => app.evaluate(() => globalThis.kulturaFirstFrame.firstBackground?.toLowerCase())).toBe(
      style === 'classic' ? '#f8f7ef' : '#101217')
    expect(await app.evaluate(() => globalThis.kulturaFirstFrame.firstAppearance)).toEqual({
      style,
      scheme: style === 'classic' ? 'light' : 'dark',
      paper: style === 'classic' ? 'rgb(247, 246, 239)' : 'rgb(16, 18, 23)',
    })
  }

  try {
    let page = await launch('light')
    await appearance(page, 'classic')
    await firstFrame('classic')
    await expect(page.getByRole('heading', { name: 'Регистрация владельца', exact: true })).toBeVisible()
    await app.close()
    for (const suffix of ['', '-shm', '-wal']) rmSync(join(profile, 'diary.sqlite3' + suffix), { force: true })
    const db = new DatabaseSync(join(profile, 'diary.sqlite3'), { enableForeignKeyConstraints: false })
    try {
      db.exec(readFileSync(new URL('./fixtures/demo.sql', import.meta.url), 'utf8'))
    } finally {
      db.close()
    }

    const profileLink = () => page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('link', { name: 'Профиль' })
    const toggle = () => page.getByRole('button', { name: 'Атлет', exact: true })
    page = await launch('light')
    await profileLink().click()
    await toggle().click()
    await appearance(page, 'alternative')
    await expect(toggle()).toHaveCSS('color', 'rgb(241, 243, 241)')
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(16, 18, 23)')
    await expect(toggle()).toHaveCSS('cursor', 'default')
    const revision = await page.evaluate(() => window.kulturaAppearance.snapshot().revision)
    await toggle().dblclick()
    await expect.poll(() => page.evaluate(() => window.kulturaAppearance.snapshot().revision)).toBe(revision + 2)
    await appearance(page, 'alternative')
    await toggle().click()
    await appearance(page, 'classic')
    await toggle().click()
    await appearance(page, 'alternative')
    await app.close()

    writeFileSync(join(profile, 'appearance.json'), JSON.stringify('classic'))
    page = await launch('dark')
    await firstFrame('alternative')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await profileLink().click()
    await page.getByRole('button', { name: 'Добавить рекорд' }).click()
    const dialog = page.getByRole('dialog', { name: 'Личный рекорд' })
    const weight = dialog.getByLabel('Масса, кг')
    await weight.fill('123,4')
    const rect = await toggle().boundingBox()
    expect(rect).not.toBeNull()
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await appearance(page, 'classic')
    await expect(weight).toHaveValue('123,4')
    await expect(page.locator('body')).toHaveCSS('transition-duration', '0s')
    await expect(weight).toBeFocused()
    const editor = await dialog.elementHandle()
    const url = page.url()
    const scroll = await page.evaluate(() => scrollY)

    await app.evaluate(({ nativeTheme }) => { nativeTheme.emit('updated') })
    await appearance(page, 'classic')
    await setSystemTheme('light')
    await setSystemTheme('dark')
    await appearance(page, 'alternative')
    await expect(weight).toHaveValue('123,4')
    await setSystemTheme('light')
    await appearance(page, 'classic')
    await expect(weight).toHaveValue('123,4')
    await expect(weight).toBeFocused()
    expect(await editor.evaluate((element) => element.isConnected)).toBe(true)
    expect(page.url()).toBe(url)
    expect(await page.evaluate(() => scrollY)).toBe(scroll)

    await app.close()

    page = await launch('dark')
    await appearance(page, 'alternative')
    await firstFrame('alternative')
    await page.goto('kultura://diary/?date=2026-12-10')
    const weightGraph = page.getByRole('button', { name: /Масса · график массы/ })
    await weightGraph.click()
    const chart = page.locator('#weight-history')
    const period = chart.getByRole('button', { name: '30 дней', exact: true })
    await period.click()
    await expect(chart.locator('.chart-line')).toBeVisible()
    await chart.scrollIntoViewIfNeeded()
    const graphScroll = await page.evaluate(() => scrollY)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide())
    await setSystemTheme('light')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show())
    await appearance(page, 'classic')
    await expect(weightGraph).toHaveAttribute('aria-expanded', 'true')
    await expect(period).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => scrollY)).toBe(graphScroll)
    console.log('Стили Electron: первый кадр, переключение, черновик, перезапуск, смена темы macOS прошли.')
  } finally {
    await app?.close()
    rmSync(launcher, { recursive: true, force: true })
    rmSync(profile, { recursive: true, force: true })
  }
}
