import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const fixture = readFileSync(new URL('./demo.sql', import.meta.url), 'utf8')

export function createDemo(profile, prepare) {
  const db = new DatabaseSync(join(profile, 'diary.sqlite3'), { enableForeignKeyConstraints: false })
  try {
    db.exec(fixture)
    const result = prepare?.(db)
    if (db.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('В демобазе нарушены связи между записями.')
    }
    return result
  } finally {
    db.close()
  }
}
