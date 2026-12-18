import { expect } from '@playwright/test'
import { launchPhotoApp, dropPhotos, watchPhotoTransitions, checkPhotoTransitions } from './photo-transition-test.mjs'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { createDemo } from './fixtures/demo.mjs'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = await mkdtemp(join(tmpdir(), 'kultura-gallery-test-'))
const profile = join(root, 'profile')
const screenshots = process.env.KULTURA_GALLERY_SCREENSHOTS
const source = process.env.KULTURA_GALLERY_PHOTO
const extension = source ? extname(source) : '.jpg'
const first = join(root, 'Снимок 1' + extension)
const second = join(root, 'Снимок 2' + extension)
const third = join(root, 'Снимок 3' + extension)
const broken = join(root, 'Ошибка.jpg')
const progress = '/progress?metric=weight&from=2026-09-20&to=2026-12-06'
const gallery = progress.replace('/progress', '/progress/gallery')
const errors = []

let app
async function launch() {
  app = await launchPhotoApp(profile)
  const page = await app.firstWindow()
  page.on('pageerror', error => errors.push(error.message))
  await expect(page.getByRole('link', { name: 'Дневник', exact: true })).toBeVisible()
  return page
}
async function mockPhotos(page) {
  await page.evaluate(() => {
    const fetchOriginal = window.fetch.bind(window)
    window.photoSelections = []
    window.fetch = (input, init) => {
      const path = new URL(typeof input === 'string' ? input : input.url ?? input.href, location.href).pathname
      if (path === '/api/bludo/gallery') return Promise.resolve(Response.json({ allowed: true, total: 2,
        items: [{ id: 'photo-1', date: null }, { id: 'photo-2', date: null }] }))
      if (path === '/api/bludo/gallery-preview') return Promise.resolve(new Response(null, { status: 404 }))
      if (path === '/api/progress-photos/import' && JSON.parse(init.body).kind === 'gallery') {
        window.photoSelections.push(JSON.parse(init.body).id)
        return Promise.resolve(Response.json({ name: 'Тестовый снимок', error: 'Проверка выбора' }))
      }
      return fetchOriginal(input, init)
    }
  })
}
async function waitPhoto(page) {
  await expect.poll(() => page.locator('.photo-diary-photo img').first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
  const ratio = await page.locator('.photo-diary-photo img').first().evaluate(img => ({
    frame: img.clientWidth / img.clientHeight, image: img.naturalWidth / img.naturalHeight,
  }))
  expect(ratio.image).toBeCloseTo(.75, 2)
  expect(ratio.frame).toBeCloseTo(ratio.image, 2)
}
try {
  await Promise.all([
    writeFile(broken, 'invalid photo'),
    source ? copyFile(source, first) :
      run('/usr/bin/sips', ['-z', '720', '540', '-s', 'format', 'jpeg', 'public/icon-512.png', '--out', first]),
  ])
  await Promise.all([
    copyFile(first, second),
    run('/usr/bin/sips', ['-z', '720', '540', '-s', 'format', 'jpeg', 'public/icon-512.png', '--out', third]),
    mkdir(profile),
  ])
  if (!source) await run('/usr/bin/swift', ['scripts/photo-date-fixture.swift', second])
  const thirdOriginal = await readFile(third)
  createDemo(profile)

  let page = await launch()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus())
  await page.setViewportSize({ width: 1240, height: 890 })
  const progressRect = await page.getByRole('link', { name: 'Прогресс', exact: true }).boundingBox()
  const recoveryRect = await page.getByRole('link', { name: 'Восстановление', exact: true }).boundingBox()
  const standardGap = recoveryRect.x - progressRect.x - progressRect.width
  expect(standardGap).toBeGreaterThan(0)
  await page.evaluate(path => history.replaceState(history.state, '', path), progress)
  await page.reload()
  await watchPhotoTransitions(page)
  const enter = page.getByRole('link', { name: 'Поза', exact: true })
  const measurements = page.getByRole('button', { name: 'Выгрузить прогресс', exact: true })
  const exportRect = await measurements.boundingBox()
  expect((await enter.boundingBox()).x - exportRect.x - exportRect.width).toBeCloseTo(standardGap, 1)
  await enter.hover()
  await expect(enter).toHaveCSS('text-decoration-line', 'none')
  await enter.click()
  await expect(page).toHaveURL('kultura://diary' + gallery)
  const scene = page.locator('.photo-diary-gallery')
  const header = page.locator('.photo-diary-header')
  const transition = page.locator('.bludo-transition')
  await expect(transition).toBeHidden()
  await expect(header.getByRole('heading', { name: 'Поза' })).toBeVisible()
  await expect(header.locator('.bludo-divider')).toHaveCount(0)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'empty.png') })
  await expect(scene.locator('canvas')).toHaveCount(0)
  const addButton = page.getByRole('button', { name: 'Добавить', exact: true })
  expect(await addButton.evaluate(button => getComputedStyle(button, '::before').content)).toBe('none')
  await expect(page.getByRole('heading', { name: 'Добавьте первое фото' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Выйти', exact: true }).click()
  await expect(page).toHaveURL('kultura://diary' + progress)
  await expect(transition).toBeHidden()
  await checkPhotoTransitions(page, 'Поза: вход и выход')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await enter.focus()
  await page.keyboard.press('Enter')
  await expect(scene).toBeVisible()
  await expect(transition).toBeHidden()
  await expect(header).toHaveCSS('animation-name', 'none')
  await expect(addButton).toBeEnabled()
  if (!process.env.KULTURA_EXECUTABLE) {
    const permission = await page.evaluate(async () => (await fetch('/api/bludo/gallery?offset=0')).json())
    expect(permission).toEqual({ allowed: false, items: [], total: 0 })
  }
  await mockPhotos(page)
  await page.keyboard.press('Meta+o')
  const picker = page.getByRole('dialog', { name: 'Добавить фотографии' })
  await expect(picker).toBeVisible()
  if (screenshots) await page.screenshot({ path: join(screenshots, 'picker.png') })
  await expect(picker.getByRole('button', { name: 'Из Finder' })).toHaveCount(0)
  await picker.getByRole('button', { name: 'Фотография 2' }).click()
  await picker.getByRole('button', { name: 'Фотография 1' }).click()
  await picker.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(picker).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.photoSelections)).toEqual(['photo-2', 'photo-1'])
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()

  await dropPhotos(page, [first, second, broken], { x: 100, y: 420 })
  const dates = page.getByRole('dialog', { name: 'Даты снимков' })
  await expect(dates.getByRole('textbox')).toHaveCount(2)
  if (!source) await expect(dates.getByRole('textbox').nth(1)).toHaveValue('29.02.2020')
  await expect(dates.getByText('Пропустить')).toHaveCount(0)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'dates.png') })
  await dates.getByRole('textbox', { name: 'Дата фото 1' }).fill('19102026')
  await dates.getByRole('textbox', { name: 'Дата фото 2' }).fill('23112026')
  await dates.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const photos = page.locator('.photo-diary-photo')
  await expect(photos.locator('time')).toHaveText(['23.11.26', '19.10.26'])
  expect((await photos.first().boundingBox()).height).toBeGreaterThan(360)
  const addRect = await page.getByRole('button', { name: 'Добавить', exact: true }).boundingBox()
  expect(addRect.x).toBeGreaterThan(600)
  expect(addRect.y).toBeLessThan(130)
  await photos.first().hover()
  await expect(photos.first()).toHaveCSS('transform', 'none')
  await waitPhoto(page)
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()

  await dropPhotos(page, [third], { x: 100, y: 420 })
  const editor = page.getByRole('dialog', { name: 'Дата снимка' })
  await editor.getByRole('button', { name: 'Сохранить' }).click()
  await expect(editor).toBeHidden()
  await expect(photos).toHaveCount(3)
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, 'gallery-three.png') })
  }
  const frames = await photos.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()))
  for (const [index, rect] of frames.entries()) {
    expect(rect.y).toBeGreaterThan(890 * .15)
    expect(rect.bottom).toBeLessThan(890)
    if (index) expect(rect.left).toBeGreaterThan(frames[index - 1].right)
  }
  await dropPhotos(page, [first], { x: 100, y: 420 })
  await editor.getByRole('textbox').fill('12082026')
  await editor.getByRole('button', { name: 'Сохранить' }).click()
  await expect(editor).toBeHidden()
  await expect(photos).toHaveCount(4)
  await page.getByRole('link', { name: 'Выйти' }).click()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await enter.click()
  await expect(scene).toBeVisible()
  await expect(photos).toHaveCount(4)
  expect(await photos.locator('img').evaluateAll(images => images.every(img => img.loading === 'eager'))).toBe(true)
  await expect(transition).toBeHidden()
  await expect(header).toHaveCSS('opacity', '1')
  await expect(photos.first().locator('img')).toHaveCSS('filter', 'none')
  await expect(photos.first().locator('time')).toHaveCSS('font-family', /Golos Text/)
  await expect(addButton).toHaveCSS('font-family', /Golos Text/)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root: doc } = await cdp.send('DOM.getDocument')
  for (const [selector, family] of [['.photo-diary-header button', 'Golos Text'], ['.photo-diary-photo time', 'Golos Text']]) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    console.log(selector, fonts)
    expect(fonts.some(font => font.familyName.includes(family) && font.isCustomFont)).toBe(true)
  }
  await cdp.detach()
  if (screenshots) await page.screenshot({ path: join(screenshots, 'darkroom.png') })
  const feed = page.locator('.photo-diary-feed')
  await expect(feed).toHaveCSS('mask-image', 'none')
  await expect(feed).toHaveCSS('scroll-snap-type', 'none')
  const wires = await page.locator('.photo-diary-slot').evaluateAll(items => items.map(item => getComputedStyle(item, '::before').display))
  expect(wires).toEqual(['block', 'none', 'none', 'block'])
  const rowGap = await page.locator('.photo-diary-slot').evaluateAll(items => items[3].getBoundingClientRect().top - Math.max(...items.slice(0, 3).map(item => item.getBoundingClientRect().bottom)))
  expect(rowGap).toBeCloseTo(16, 0)
  await expect(photos.last().locator('img')).toHaveCSS('opacity', '1')
  await feed.hover()
  await page.mouse.wheel(0, 500)
  await expect(photos.last()).toBeInViewport({ ratio: .99 })
  await expect(photos.last().locator('time')).toHaveText('12.08.26')
  const fourth = await photos.last().boundingBox()
  expect(fourth.x + fourth.width / 2).toBeCloseTo(620, 0)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'gallery-fourth.png') })
  if (screenshots) {
    await page.getByRole('link', { name: 'Выйти', exact: true }).click()
    await page.waitForTimeout(100)
    await page.screenshot({ path: join(screenshots, 'dim.png') })
    await page.waitForTimeout(90)
    await page.screenshot({ path: join(screenshots, 'off.png') })
    await expect(page).toHaveURL('kultura://diary' + progress)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await enter.click()
    await expect(photos).toHaveCount(4)
    await photos.last().scrollIntoViewIfNeeded()
  } else {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  const confirmation = page.getByRole('dialog', { name: 'Удалить фотографию?' })
  await photos.last().click()
  await confirmation.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(photos).toHaveCount(3)
  const today = new Date()
  const localDate = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')].join('-')
  await expect(photos.first().locator('time')).toHaveAttribute('datetime', localDate)

  await photos.nth(1).click()
  await expect(confirmation.getByRole('textbox')).toHaveCount(0)
  await expect(addButton).toHaveCSS('opacity', '1')
  await expect(confirmation.getByRole('button')).toHaveCount(2)
  await confirmation.getByRole('button', { name: 'Отмена' }).click()
  await expect(confirmation).toBeHidden()
  await expect(photos.nth(1).locator('time')).toHaveText('23.11.26')
  const dateStatus = await page.evaluate(async () => {
    const { entries } = await (await fetch('/api/progress-photos')).json()
    return (await fetch('/api/progress-photos/dates', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kultura-Request': '1' },
      body: JSON.stringify([{ id: entries[0].id, date: '2026-11-25' }]),
    })).status
  })
  expect(dateStatus).toBe(409)
  await photos.first().click()
  await expect(confirmation.locator('.photo-diary-mark')).toHaveCount(0)
  await confirmation.getByRole('button', { name: 'Отмена' }).click()
  await expect(confirmation).toBeHidden()
  await photos.first().click()
  await confirmation.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(photos).toHaveCount(2)
  expect((await readdir(join(profile, 'progress-photos', 'Entries'))).length).toBe(2)
  expect(await readFile(third)).toEqual(thirdOriginal)

  await app.close()
  page = await launch()
  await page.setViewportSize({ width: 1240, height: 890 })
  await page.getByRole('link', { name: 'Прогресс', exact: true }).click()
  await page.getByRole('link', { name: 'Поза', exact: true }).click()
  await expect(page.locator('.photo-diary-photo time')).toHaveText(['23.11.26', '19.10.26'])
  await waitPhoto(page)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'gallery.png'), animations: 'disabled' })

  await expect(page.locator('.photo-diary-header .bludo-button')).toHaveText(['Добавить', 'Выйти'])
  await page.setViewportSize({ width: 520, height: 520 })
  await expect(page.getByRole('button', { name: 'Добавить', exact: true })).toBeInViewport()
  await expect(page.getByRole('link', { name: 'Выйти', exact: true })).toBeInViewport()
  await waitPhoto(page)
  if (screenshots) await page.screenshot({ path: join(screenshots, 'gallery-narrow.png'), animations: 'disabled' })
  const privateStatus = await page.evaluate(async () => {
    const preview = document.querySelector('.photo-diary-photo img').src
    await fetch('/api/logout', { method: 'POST', body: '{}', headers: { 'X-Kultura-Request': '1' } })
    return Promise.all(['/api/progress-photos', preview]
      .map(async path => (await fetch(path)).status))
  })
  expect(privateStatus).toEqual([401, 401])
  expect(errors).toEqual([])
  console.log('Electron: «Поза» и уменьшение движения, выбор «Фото» (тестовый ответ), перетаскивание, пакетный импорт, даты, удаление, четвёртый кадр, перезапуск и закрытая сессия.')
  if (source) console.log('Портретный исходник проверен: ' + basename(source))
} finally {
  await app?.close()
  await rm(root, { recursive: true, force: true })
}
