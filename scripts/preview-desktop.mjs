import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const project = fileURLToPath(new URL('../', import.meta.url))
const fixture = readFileSync(new URL('./fixtures/demo.sql', import.meta.url), 'utf8')
const profile = mkdtempSync(join(tmpdir(), 'kultura-demo-'))

try {
  const database = join(profile, 'diary.sqlite3')
  const db = new DatabaseSync(database, { enableForeignKeyConstraints: false })
  try {
    db.exec(fixture)
    if (db.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('В демобазе нарушены связи между записями.')
    }
  } finally {
    db.close()
  }
  chmodSync(database, 0o600)
  execFileSync('/usr/bin/open', [
    '-na', join(project, 'node_modules/electron/dist/Electron.app'),
    '--args', join(project, 'dist-desktop'), '--user-data-dir=' + profile,
  ])
  console.log('Демопрофиль «Культуры» открыт: ' + profile)
} catch (error) {
  rmSync(profile, { recursive: true, force: true })
  throw error
}
