import { app, BrowserWindow, dialog, Menu, net, protocol, session } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createLocalApi } from './api.js'
import { openDiary } from './db.js'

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
const userData = app.commandLine.getSwitchValue('user-data-dir') || join(app.getPath('appData'), 'Культура')
mkdirSync(userData, { recursive: true, mode: 0o700 })
app.setPath('userData', userData)

function isLocalUrl(url: URL) {
  return url.protocol === scheme + ':' && url.host === host && !url.username && !url.password
}

function openWindow(localSession: Electron.Session) {
  const window = new BrowserWindow({
    width: 1240,
    height: 890,
    minWidth: 520,
    minHeight: 520,
    backgroundColor: '#f8f7ef',
    show: false,
    webPreferences: {
      session: localSession,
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
  window.once('ready-to-show', () => window.show())
  void window.loadURL(appOrigin + '/').catch(() => {
    dialog.showErrorBox('Культура', 'Не удалось открыть окно приложения.')
    app.quit()
  })
}

async function start() {
  await app.whenReady()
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
  const api = createLocalApi(db)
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
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openWindow(localSession) })
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (!window) return openWindow(localSession)
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  openWindow(localSession)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  void start().catch((error: unknown) => {
    dialog.showErrorBox('Культура', error instanceof Error ? error.message : 'Не удалось открыть дневник.')
    app.exit(1)
  })
}
