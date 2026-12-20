import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, powerMonitor, protocol, session } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appearanceChannels, appearances } from '../shared/appearance.js'
import { bludoDropChannel } from '../shared/bludo.js'
import { createLocalApi } from './api.js'
import { createAppearance } from './appearance.js'
import { openDiary } from './db.js'

const backgroundTest = process.argv.includes('--kultura-test') && app.commandLine.hasSwitch('user-data-dir')
if (backgroundTest && process.platform === 'darwin') app.setActivationPolicy('prohibited')

const scheme = 'kultura'
const host = 'diary'
const appOrigin = `${scheme}://${host}`
const renderer = new URL('./renderer/', import.meta.url)
const csp = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", "font-src 'self'", "connect-src 'self'",
  "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ')
const appAssets = /^\/(?:assets\/[a-zA-Z0-9_.-]+|icon-(?:32|192|512)\.png|manifest\.webmanifest)$/

protocol.registerSchemesAsPrivileged([{
  scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: true },
}])

app.setName('Культура')
const preview = app.isPackaged && existsSync(join(process.resourcesPath, 'kultura-preview'))
const userData = app.commandLine.getSwitchValue('user-data-dir') ||
  join(app.getPath('appData'), preview ? 'Культура (демо)' : 'Культура')
mkdirSync(userData, { recursive: true, mode: 0o700 })
app.setPath('userData', userData)

function isLocalUrl(url: URL) {
  return url.protocol === scheme + ':' && url.host === host && !url.username && !url.password
}

function openWindow(
  localSession: Electron.Session,
  appearance: ReturnType<typeof createAppearance>,
  onAppearanceReady: Map<number, (revision: number) => void>,
  onReady?: () => void,
) {
  const window = new BrowserWindow({
    width: 1240,
    height: 890,
    minWidth: 520,
    minHeight: 520,
    backgroundColor: appearances[appearance.state.style].windowBackground,
    show: false,
    focusable: !backgroundTest,
    webPreferences: {
      session: localSession,
      backgroundThrottling: !backgroundTest,
      preload: fileURLToPath(new URL('./appearance-preload.cjs', import.meta.url)),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })
  window.setTitle('')
  window.on('page-title-updated', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (!isLocalUrl(new URL(event.url))) event.preventDefault()
  })
  let painted = false
  let appliedRevision = -1
  const contentsId = window.webContents.id
  function showWhenReady() {
    if (!painted || appliedRevision !== appearance.state.revision) return
    onAppearanceReady.delete(contentsId)
    if (backgroundTest) window.emit('kultura-ready')
    else window.show()
    onReady?.()
  }
  onAppearanceReady.set(contentsId, (revision) => {
    appliedRevision = revision
    showWhenReady()
  })
  window.once('ready-to-show', () => {
    painted = true
    showWhenReady()
  })
  window.once('closed', () => onAppearanceReady.delete(contentsId))
  const demo = app.commandLine.hasSwitch('user-data-dir')
  const initialPath = demo && app.commandLine.hasSwitch('preview-gallery') ? '/progress/gallery'
    : demo && app.commandLine.hasSwitch('preview-bludo') ? '/nutrition/bludo' : '/'
  void window.loadURL(appOrigin + initialPath).catch(() => {
    if (backgroundTest) console.error('Ошибка запуска Electron')
    else dialog.showErrorBox('Культура', 'Не удалось открыть окно приложения.')
    app.quit()
  })
  return window
}

async function start() {
  await app.whenReady()
  const isAppearanceFrame = (frame: Electron.WebFrameMain | null) =>
    frame && URL.canParse(frame.url) && isLocalUrl(new URL(frame.url))
  const onAppearanceReady = new Map<number, (revision: number) => void>()
  const appearance = createAppearance(() => nativeTheme.shouldUseDarkColors ? 'alternative' : 'classic', (state) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.setBackgroundColor(appearances[state.style].windowBackground)
      if (isAppearanceFrame(window.webContents.mainFrame)) window.webContents.send(appearanceChannels.change, state)
    }
  })
  const isAppearanceSender = (event: Electron.IpcMainEvent) =>
    event.senderFrame === event.sender.mainFrame && isAppearanceFrame(event.senderFrame)
  ipcMain.on(appearanceChannels.snapshot, (event) => {
    event.returnValue = isAppearanceSender(event) ? appearance.state : null
  })
  ipcMain.on(appearanceChannels.ready, (event, revision: number) => {
    if (isAppearanceSender(event)) onAppearanceReady.get(event.sender.id)?.(revision)
  })
  ipcMain.on(appearanceChannels.toggle, (event) => {
    if (isAppearanceSender(event)) appearance.toggle()
  })
  nativeTheme.on('updated', appearance.syncSystemStyle)
  powerMonitor.on('resume', appearance.syncSystemStyle)
  app.once('will-quit', () => {
    nativeTheme.off('updated', appearance.syncSystemStyle)
    powerMonitor.off('resume', appearance.syncSystemStyle)
  })
  const db = openDiary(join(app.getPath('userData'), 'diary.sqlite3'), new URL('./migrations/', import.meta.url))
  app.once('will-quit', () => db.close())

  const localSession = session.fromPartition('kultura')
  localSession.setPermissionRequestHandler((contents, permission, reply) => {
    const source = contents.getURL()
    reply(permission === 'clipboard-sanitized-write' && URL.canParse(source) && isLocalUrl(new URL(source)))
  })
  localSession.setPermissionCheckHandler((_contents, permission, origin) =>
    permission === 'clipboard-sanitized-write' && URL.canParse(origin) && isLocalUrl(new URL(origin)))
  localSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_details, reply) => reply({ cancel: true }))
  const api = createLocalApi(db, app.getPath('userData'))
  ipcMain.handle(bludoDropChannel, (event, paths: unknown) =>
    event.senderFrame === event.sender.mainFrame && isAppearanceFrame(event.senderFrame) ? api.photoDrop(paths) : [])
  app.on('browser-window-created', (_event, window) => window.on('closed', api.lockPrivateNotes))
  localSession.protocol.handle(scheme, async (request) => {
    const url = new URL(request.url)
    if (!isLocalUrl(url)) return new Response(null, { status: 404 })
    if (url.pathname.startsWith('/api/')) {
      const origin = (request as Request & { initiatorOrigin?: string }).initiatorOrigin
      if (origin !== appOrigin) return new Response(null, { status: 403 })
      return api.route(request, url)
    }
    if (request.method !== 'GET') return new Response(null, { status: 405 })
    const file = appAssets.test(url.pathname) ? url.pathname.slice(1) : 'index.html'
    try {
      const response = await net.fetch(new URL(file, renderer).href)
      const headers = new Headers(response.headers)
      headers.set('Content-Security-Policy', csp)
      headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  })

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Культура', submenu: [
      { label: 'О Культуре', role: 'about' },
      { type: 'separator' },
      { label: 'Завершить Культуру', role: 'quit', registerAccelerator: false },
    ] },
    { label: 'Правка', submenu: [
      { label: 'Отменить', role: 'undo' }, { label: 'Повторить', role: 'redo' },
      { type: 'separator' },
      { label: 'Вырезать', role: 'cut' }, { label: 'Копировать', role: 'copy' },
      { label: 'Вставить', role: 'paste' }, { label: 'Выделить всё', role: 'selectAll' },
    ] },
    { label: 'Окно', submenu: [
      { label: 'Закрыть окно', role: 'close', registerAccelerator: false }, { label: 'Свернуть', role: 'minimize', registerAccelerator: false },
      { label: 'Полноэкранный режим', role: 'togglefullscreen', registerAccelerator: false },
    ] },
  ]))
  const open = (onReady?: () => void) => openWindow(localSession, appearance, onAppearanceReady, onReady)
  app.on('activate', () => {
    appearance.syncSystemStyle()
    if (!BrowserWindow.getAllWindows().length) open()
  })
  app.on('second-instance', () => {
    if (backgroundTest) return
    const [window] = BrowserWindow.getAllWindows()
    if (!window) return open()
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  open(() => {
    void api.preparePhotoStorage().catch(error => console.error('Не удалось обновить метаданные фотодневника:', error instanceof Error ? error.message : 'Ошибка'))
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  void start().catch((error: unknown) => {
    if (backgroundTest) console.error('Ошибка запуска Electron')
    else dialog.showErrorBox('Культура', error instanceof Error ? error.message : 'Не удалось открыть дневник.')
    app.exit(1)
  })
}
