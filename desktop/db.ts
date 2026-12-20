import { normalizePlan } from '../shared/programText.js'
import { chmodSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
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
  ['0017_program_history_labels.sql'],
  ['0018_caffeine_dose.sql'],
  ['0019_exercise_names.sql'],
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
      const rebuild = migrations[i].includes('0017_program_history_labels.sql')
      if (rebuild) sqlite.exec('PRAGMA foreign_keys = OFF')
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        if (migrations[i].includes('0019_exercise_names.sql')) {
          sqlite.function('exercise_names', (value) => normalizePlan(String(value)))
        }
        for (const file of migrations[i]) sqlite.exec(readFileSync(new URL(file, folder), 'utf8'))
        if (rebuild && sqlite.prepare('PRAGMA foreign_key_check').get()) throw new Error('Нарушены связи записей.')
        sqlite.exec(`PRAGMA user_version = ${i + 1}; COMMIT;`)
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      } finally {
        if (rebuild) sqlite.exec('PRAGMA foreign_keys = ON')
      }
    }
  } catch (error) {
    sqlite.close()
    throw error
  }
  const statements = new Map<string, StatementSync>()
  const connection: Connection = {
    async execute(query) {
      const { sql, params } = dialect.sqlToQuery(query)
      const args = params.map((value) => typeof value === 'boolean' ? Number(value) : value as SQLInputValue)
      let statement = statements.get(sql)
      if (!statement) {
        statement = sqlite.prepare(sql)
        if (statements.size >= 64) statements.delete(statements.keys().next().value!)
        statements.set(sql, statement)
      }
      return { rows: statement.all(...args) }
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
      statements.clear()
      sqlite.close()
    },
  }
}
