import { expect } from '@playwright/test'
import { launchPhotoApp, dropPhotos, watchPhotoTransitions, checkPhotoTransitions } from './photo-transition-test.mjs'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDemo } from './fixtures/demo.mjs'
import { promisify } from 'node:util'
import { importBludo } from './import-bludo.mjs'

const run = promisify(execFile)
const root = await mkdtemp(join(tmpdir(), 'kultura-bludo-test-'))
const profile = join(root, 'profile')
const source = join(root, 'Bludo')
const pictures = join(root, 'Desktop')
let app
const tests = { rendererErrors: [] }
const windowState = () => app.evaluate(({ BrowserWindow }) => {
  const [window] = BrowserWindow.getAllWindows()
  return { bounds: window.getBounds(), fullscreen: window.isFullScreen() }
})

async function launch() {
  app = await launchPhotoApp(profile)
  await app.evaluate(({ nativeTheme }) => {
    nativeTheme.themeSource = 'light'
  })
  const page = await app.firstWindow()
  page.on('pageerror', error => tests.rendererErrors.push(error.message))
  await page.evaluate(() => {
    window.bludoClosings = []
    const observer = new MutationObserver(records => {
      for (const { target } of records) {
        if (target.matches('.bludo-dialog[data-closing]')) {
          window.bludoClosings.push([target.dataset.presentation, getComputedStyle(target).animationName])
        }
      }
    })
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-closing'] })
  })
  await expect(page.locator('html')).toHaveAttribute('data-kultura-appearance', 'classic')
  await expect(page.getByRole('link', { name: 'Питание' })).toBeVisible()
  return page
}

async function openFeed(page, motion = false) {
  await page.emulateMedia({ reducedMotion: motion ? 'no-preference' : 'reduce' })
  if (motion) await page.evaluate(() => {
    window.originalIdleCallback = window.requestIdleCallback
    window.requestIdleCallback = () => 0
  })
  await page.getByRole('link', { name: 'Питание' }).click()
  const link = page.getByRole('link', { name: 'Блюдо' })
  const preparing = motion && page.waitForRequest(request => request.url().endsWith('/api/bludo?prepare=1'))
  await link.hover()
  if (preparing) await preparing
  await expect(link).toHaveCSS('text-decoration-line', 'none')
  const before = await windowState()
  const start = performance.now()
  const transition = page.locator('.bludo-transition')
  if (motion) {
    const entries = await page.evaluate(() => history.length)
    await link.evaluate(anchor => {
      anchor.click()
      anchor.click()
    })
    await expect(transition).toBeVisible()
    await expect(transition).toHaveAttribute('data-direction', 'enter')
    await expect(page).toHaveURL(/\/nutrition$/)
    await expect(page.getByRole('heading', { name: 'Блюдо', exact: true })).toBeVisible()
    await page.evaluate(() => { window.requestIdleCallback = window.originalIdleCallback })
    await expect(transition).toBeHidden()
    expect(await page.evaluate(() => history.length)).toBe(entries + 1)
    await expect(page.getByRole('heading', { name: 'Блюдо', exact: true })).toBeFocused()
  } else await link.click()
  await expect(page.getByRole('heading', { name: 'Блюдо', exact: true })).toBeVisible()
  await expect.poll(() => page.locator('.photo-diary-photo img').first()
    .evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
  const loaded = Math.round(performance.now() - start)
  expect(await windowState()).toEqual(before)
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toHaveCount(0)
  const header = page.locator('.bludo-header-actions')
  await expect(header.getByRole('button', { name: 'Добавить' }).locator('svg')).toHaveCount(0)
  await expect(header.getByRole('button', { name: 'Добавить' })).toHaveCSS('font-family', /Golos Text/)
  await expect(header.getByRole('link', { name: 'Выйти' })).toBeVisible()
  return loaded
}


try {
  await Promise.all([mkdir(profile), mkdir(source), mkdir(pictures)])
  createDemo(profile)
  let page = await launch()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 60
    canvas.height = 100
    const context = canvas.getContext('2d')
    context.fillStyle = '#a04d2d'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#f4ca91'
    context.fillRect(10, 20, 40, 60)
    return canvas.toDataURL().split(',')[1]
  })
  const good = join(pictures, 'Абрикос.png')
  const heic = join(pictures, 'Груша.heic')
  await writeFile(good, Buffer.from(png, 'base64'))
  await writeFile(join(pictures, 'Плохой.jpg'), 'invalid photo')
  await run('/usr/bin/sips', ['-s', 'format', 'heic', good, '--out', heic])
  await run('/usr/bin/swift', ['scripts/photo-date-fixture.swift', heic])
  const originalID = randomUUID().toUpperCase()
  await mkdir(join(source, originalID))
  const metadata = JSON.stringify({ id: originalID, caption: 'Исходная подпись', addedAt: 789123456.1234, filename: 'photo.png' })
  await writeFile(join(source, originalID, 'metadata.json'), metadata)
  await writeFile(join(source, originalID, 'photo.png'), Buffer.from(png, 'base64'))
  expect(await importBludo(source, profile)).toEqual({ imported: 1, existing: 0, issues: [] })
  expect(await importBludo(source, profile)).toEqual({ imported: 0, existing: 1, issues: [] })

  const copiedMetadata = join(profile, 'bludo', 'Entries', originalID, 'metadata.json')
  expect(JSON.parse(await readFile(copiedMetadata, 'utf8'))).not.toHaveProperty('caption')
  await writeFile(copiedMetadata, metadata)
  await app.close()
  page = await launch()
  await watchPhotoTransitions(page)
  tests.coldWithMotionMs = await openFeed(page, true)
  const motionCover = page.locator('.bludo-transition')
  await page.evaluate(() => {
    window.bludoRevealClicks = []
    document.addEventListener('click', event => {
      const link = event.target.closest('a[data-bludo-motion]')
      if (link && document.querySelector('.bludo-transition[data-phase="reveal"]')) {
        window.bludoRevealClicks.push(link.dataset.bludoMotion)
      }
    }, { capture: true })
  })
  await page.getByRole('link', { name: 'Выйти', exact: true }).click()
  await expect(motionCover).toHaveAttribute('data-phase', 'reveal')
  await page.getByRole('link', { name: 'Блюдо', exact: true }).click()
  await expect(motionCover).toHaveAttribute('data-phase', 'reveal')
  await page.getByRole('link', { name: 'Выйти', exact: true }).click()
  await expect(motionCover).toHaveAttribute('data-phase', 'reveal')
  await page.getByRole('link', { name: 'Блюдо', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Блюдо', exact: true })).toBeVisible()
  await expect(motionCover).toBeHidden()
  expect(await page.evaluate(() => window.bludoRevealClicks)).toEqual(['enter', 'exit', 'enter'])
  await expect(page.locator('.photo-diary-photo')).toHaveCount(1)
  await expect(page.getByText('Исходная подпись')).toHaveCount(0)
  expect(JSON.parse(await readFile(copiedMetadata, 'utf8'))).not.toHaveProperty('caption')
  await expect(page.locator('.photo-diary-photo img').first()).toHaveCSS('object-fit', 'fill')
  const imageType = await page.locator('.photo-diary-photo img').first().evaluate(async image =>
    (await fetch(image.src)).headers.get('content-type'))
  expect(imageType).toBe('image/png')
  await page.evaluate(() => {
    const fetchOriginal = window.fetch.bind(window)
    window.gallerySelections = []
    window.fetch = (input, init) => {
      const path = new URL(typeof input === 'string' ? input : input.url ?? input.href, location.href).pathname
      if (path === '/api/bludo/gallery') return Promise.resolve(Response.json({ allowed: true, total: 2,
        items: [{ id: 'test-gallery-1', date: null }, { id: 'test-gallery-2', date: null }] }))
      if (path === '/api/bludo/import') {
        const source = JSON.parse(init.body)
        if (source.kind === 'gallery') {
          window.gallerySelections.push(source.id)
          return Promise.resolve(Response.json({ name: 'Тестовое фото', error: 'Тестовый ответ' }))
        }
      }
      return fetchOriginal(input, init)
    }
  })
  const startPicker = performance.now()
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Фотография 1' })).toBeVisible()
  tests.pickerMs = Math.round(performance.now() - startPicker)
  let picker = page.getByRole('dialog')
  await expect(picker.getByRole('textbox')).toHaveCount(0)
  await expect(picker.getByRole('button')).toHaveCount(4)
  await expect(picker.locator('.bludo-divider')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(picker).toHaveCSS('animation-duration', '0.2s')
  await expect(picker.getByRole('button', { name: 'Добавить', exact: true })).toBeDisabled()
  await picker.getByRole('button', { name: 'Фотография 2' }).click()
  await picker.getByRole('button', { name: 'Фотография 1' }).click()
  await picker.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page.locator('.photo-diary-notice')).toBeVisible()
  expect(await page.evaluate(() => window.gallerySelections)).toEqual(['test-gallery-2', 'test-gallery-1'])
  await page.getByRole('button', { name: 'Закрыть' }).click()

  await expect(page.locator('dialog[open]')).toHaveCount(0)
  const importStart = performance.now()
  await dropPhotos(page, [good, heic, join(pictures, 'Плохой.jpg')])
  await expect(picker.getByRole('heading', { name: 'Даты снимков' })).toBeVisible()
  tests.importMs = Math.round(performance.now() - importStart)
  await expect(picker.getByRole('textbox')).toHaveCount(2)
  await expect(picker.getByRole('textbox').nth(1)).toHaveValue('29.02.2020')
  await picker.getByRole('textbox').first().fill('25112026')
  await picker.getByRole('button', { name: 'Сохранить' }).click()
  await expect(picker).toBeHidden()
  await page.getByRole('button', { name: 'Закрыть' }).click()
  await expect(page.locator('.photo-diary-photo')).toHaveCount(3)
  const rows = await page.locator('.photo-diary-photo').evaluateAll(items => items.map(item => item.getBoundingClientRect().top))
  expect(new Set(rows).size).toBe(3)
  const secondClipTop = await page.locator('.photo-diary-photo').nth(1).evaluate(item =>
    item.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(item, '::after').top))
  const feedBottom = await page.locator('.photo-diary-feed').evaluate(item => item.getBoundingClientRect().bottom)
  expect(secondClipTop).toBeGreaterThanOrEqual(feedBottom)
  expect(await page.locator('.photo-diary-photo').first().evaluate(item => getComputedStyle(item, '::after').backgroundPosition)).toBe('18% 50%, 82% 50%')
  const imported = page.locator('.photo-diary-photo', { has: page.locator('time[datetime="2026-11-25"]') })
  await expect(imported).toBeVisible()
  await imported.click()
  await expect(picker.getByRole('heading', { name: 'Удалить фотографию?' })).toBeVisible()
  await expect(picker.getByRole('textbox')).toHaveCount(0)
  await picker.getByRole('button', { name: 'Отмена' }).click()
  await expect(picker).toBeHidden()
  const heicCopy = (await readdir(join(profile, 'bludo', 'Entries'))).filter(name => name !== originalID)
  let verifiedHEIC = false
  for (const name of heicCopy) {
    const path = join(profile, 'bludo', 'Entries', name, 'photo.heic')
    const data = await readFile(path).catch(() => null)
    if (data) verifiedHEIC = data.equals(await readFile(heic))
  }
  expect(verifiedHEIC).toBe(true)
  for (const image of await page.locator('.photo-diary-photo img').all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true)
  }

  await dropPhotos(page, [good])
  await expect(picker.getByRole('heading', { name: 'Дата снимка' })).toBeVisible()
  await expect(picker.getByText('Пропустить')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()
  await expect(page.locator('.photo-diary-photo')).toHaveCount(4)

  await app.evaluate(({ BrowserWindow, nativeTheme }) => {
    BrowserWindow.getAllWindows()[0].setSize(520, 520)
    nativeTheme.themeSource = 'dark'
  })
  await expect(page.locator('html')).toHaveAttribute('data-kultura-appearance', 'alternative')
  await expect(page.getByRole('heading', { name: 'Блюдо', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(picker.getByRole('button', { name: 'Добавить', exact: true })).toBeInViewport()
  await expect(picker.getByRole('button', { name: 'Фотография 1' })).toBeInViewport()
  expect(await page.locator('.bludo').evaluate(element => {
    const dialog = element.querySelector('dialog')
    return [element.scrollWidth <= element.clientWidth, dialog.scrollWidth <= dialog.clientWidth]
  })).toEqual([true, true])
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)

  const beforeExit = await windowState()
  const stateRequests = []
  const recordState = request => {
    if (new URL(request.url()).pathname === '/api/state') stateRequests.push(request.url())
  }
  page.on('request', recordState)
  const exitStart = performance.now()
  await page.getByRole('link', { name: 'Выйти', exact: true }).click()
  const exitTransition = page.locator('.bludo-transition')
  await expect(exitTransition).toBeVisible()
  await expect(exitTransition).toHaveAttribute('data-direction', 'exit')
  await expect(page.getByRole('heading', { name: 'Питание', exact: true })).toBeVisible()
  await expect(exitTransition).toBeHidden()
  tests.exitWithMotionMs = Math.round(performance.now() - exitStart)
  await checkPhotoTransitions(page, 'Блюдо: вход, быстрые переключения и выход')
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toBeVisible()
  expect(await windowState()).toEqual(beforeExit)
  page.off('request', recordState)
  expect(stateRequests).toEqual([])
  tests.reopenMs = await openFeed(page)
  await app.close()

  page = await launch()
  picker = page.getByRole('dialog')
  tests.restartMs = await openFeed(page)
  await expect(page.locator('.photo-diary-photo')).toHaveCount(4)
  await expect(page.locator('time[datetime="2026-11-25"]')).toHaveCount(1)
  const copied = page.locator('.photo-diary-photo', { has: page.locator('img[src$="' + originalID + '"]') })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const deleteOpenStart = performance.now()
  await copied.click()
  await expect(picker.getByRole('heading', { name: 'Удалить фотографию?' })).toBeVisible()
  await expect(page.locator('.bludo-header-actions button')).toBeDisabled()
  await expect(page.locator('.bludo-header-actions button')).toHaveCSS('opacity', '1')
  tests.deleteOpenMs = Math.round(performance.now() - deleteOpenStart)
  await expect(picker.getByText(/Корзину/)).toHaveCount(0)
  await expect(picker).toHaveCSS('animation-name', 'none')
  await picker.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await copied.click()
  await expect(picker.getByRole('heading', { name: 'Удалить фотографию?' })).toBeVisible()
  const deleteStart = performance.now()
  await picker.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.locator('.photo-diary-photo')).toHaveCount(3)
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => window.bludoClosings)).toContainEqual(['trash', 'bludo-dialog-disappear'])
  tests.deleteMs = Math.round(performance.now() - deleteStart)
  expect(await readFile(join(source, originalID, 'metadata.json'), 'utf8')).toBe(metadata)
  expect((await readFile(join(source, originalID, 'photo.png'))).toString('base64')).toBe(png)

  const checks = await page.evaluate(async (id) => {
    const logout = await fetch('/api/logout', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Kultura-Request': '1' }, body: '{}' })
    return Promise.all([logout.status, ...['/api/bludo', '/api/bludo/preview?id=' + id].map(async path => (await fetch(path)).status)])
  }, originalID)
  expect(checks).toEqual([200, 401, 401])
  expect(tests.rendererErrors).toEqual([])
  console.log('Electron: история, выбор из галереи, перетаскивание PNG/HEIC, даты, перезапуск, Корзина, оформление и сохранение размера окна при входе и выходе, оба размера и темы, защита сессии.', tests)
} finally {
  await app?.close().catch(() => undefined)
  await rm(root, { recursive: true, force: true })
}
