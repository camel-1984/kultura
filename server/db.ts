import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
export { assert, first, Problem, rows, type Connection } from './data.js'

if (!process.env.DATABASE_URL) throw new Error('Задайте DATABASE_URL')
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 })
export const db = drizzle(pool)
export const migrateDb = async () => {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock(180253)')
    await migrate(drizzle(client), { migrationsFolder: 'server/migrations' })
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock(180253)')
    } finally {
      client.release()
    }
  }
}
