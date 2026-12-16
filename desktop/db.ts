import { chmodSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core'
import type { Connection } from '../server/data.js'

const dialect = new SQLiteSyncDialect()
const migrations = [
  ['0001_diary.sql', '0001_catalog.sql'],
  ['0002_diary_review.sql'],
  ['0003_nutrition_days.sql'],
  ['0004_workout_rating.sql'],
  ['0005_program_activations.sql'],
  ['0006_private_notes.sql'],
  ['0007_private_note_password.sql'],
  ['0008_supplement_settings.sql'],
  ['0009_supplement_day_dose.sql'],
  ['0010_program_frequency.sql'],
  ['0011_training_duration_and_note_time.sql'],
  ['0012_program_catalog_and_note_marks.sql'],
  ['0013_program_switch_dates.sql'],
  ['0014_accessory_routine.sql'],
  ['0015_accessory_label.sql'],
  ['0016_extras_label.sql'],
]

export function openDiary(path: string, folder: URL) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const sqlite = new DatabaseSync(path)
  try {
    chmodSync(path, 0o600)
    sqlite.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;')
    const version = Number(sqlite.prepare('PRAGMA user_version').get()?.user_version)
    if (version > migrations.length) throw new Error('Для этой базы нужна более новая версия Культуры.')
    for (let i = version; i < migrations.length; i++) {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        for (const file of migrations[i]) sqlite.exec(readFileSync(new URL(file, folder), 'utf8'))
        sqlite.exec(`PRAGMA user_version = ${i + 1}; COMMIT;`)
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    }
  } catch (error) {
    sqlite.close()
    throw error
  }
  const connection: Connection = {
    async execute(query) {
      const { sql, params } = dialect.sqlToQuery(query)
      const args = params.map((value) => typeof value === 'boolean' ? Number(value) : value as SQLInputValue)
      return { rows: sqlite.prepare(sql).all(...args) }
    },
  }
  return {
    connection,
    async transaction<T>(work: (cx: Connection) => Promise<T>) {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        const result = await work(connection)
        sqlite.exec('COMMIT')
        return result
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
    close() {
      sqlite.close()
    },
  }
}
