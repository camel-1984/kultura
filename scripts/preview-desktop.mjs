import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { createDemo } from './fixtures/demo.mjs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { importBludo } from './import-bludo.mjs'

const project = fileURLToPath(new URL('../', import.meta.url))
const { values } = parseArgs({ options: {
  'test-photos': { type: 'boolean' },
  app: { type: 'string' }, 'bludo-source': { type: 'string' }, 'gallery-photo': { type: 'string' },
} })
const profile = mkdtempSync(join(tmpdir(), 'kultura-demo-'))

try {
  createDemo(profile)
  chmodSync(join(profile, 'diary.sqlite3'), 0o600)
  if (values['test-photos']) {
    if (values['bludo-source'] || values['gallery-photo']) throw new Error('Выберите один источник фотографий.')
    execFileSync('/usr/bin/swift', [join(project, 'scripts/fixtures/photos.swift'), profile], { stdio: 'inherit' })
  }
  if (values['bludo-source']) {
    const report = await importBludo(values['bludo-source'], profile)
    if (report.issues.length) throw new Error('Не удалось полностью скопировать фотодневник: ' + JSON.stringify(report.issues))
    console.log('Сверены оригиналы и метаданные «Блюда»: ' + (report.imported + report.existing))
  }
  const demoPhoto = values['gallery-photo']
  if (demoPhoto) {
    const filename = 'photo' + extname(demoPhoto).toLowerCase()
    if (!/^photo\.(jpe?g|png|heic|heif)$/.test(filename)) throw new Error('Выберите HEIC/HEIF, JPEG или PNG.')
    for (const [index, date] of ['2026-06-08', '2026-07-11', '2026-08-12', '2026-09-14', '2026-10-21', '2026-12-06'].entries()) {
      const id = randomUUID().toUpperCase()
      const directory = join(profile, 'progress-photos', 'Entries', id)
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      copyFileSync(demoPhoto, join(directory, filename))
      chmodSync(join(directory, filename), 0o600)
      const addedAt = Date.now() / 1000 - 978307200 + index
      writeFileSync(join(directory, 'metadata.json'), JSON.stringify({ id, addedAt, filename, date }), { mode: 0o600 })
    }
    console.log('В демогалерею добавлены шесть копий снимка.')
  }
  const bundle = values.app ? resolve(values.app) : join(project, 'node_modules/electron/dist/Electron.app')
  execFileSync('/usr/bin/open', [
    '-na', bundle, '--args', ...(values.app ? [] : [join(project, 'dist-desktop')]), '--user-data-dir=' + profile,
    ...(demoPhoto ? ['--preview-gallery'] : values['bludo-source'] ? ['--preview-bludo'] : []),
  ])
  console.log('Демопрофиль «Культуры» открыт: ' + profile)
} catch (error) {
  rmSync(profile, { recursive: true, force: true })
  throw error
}
