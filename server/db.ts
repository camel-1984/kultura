import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql, type SQL } from 'drizzle-orm'

if (!process.env.DATABASE_URL) throw new Error('Задайте DATABASE_URL')
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 })
export const db = drizzle(pool)
export type Connection = Pick<typeof db, 'execute'>
export const rows = async <T = Record<string, unknown>>(cx: Connection, query: SQL) =>
  (await cx.execute(query)).rows as T[]
export const first = async <T = Record<string, unknown>>(cx: Connection, query: SQL) =>
  (await rows<T>(cx, query))[0]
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
export class Problem extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message)
  }
}
export function assert(ok: unknown, status: number, message: string): asserts ok {
  if (!ok) throw new Problem(status, message)
}
export function columns(object: Record<string, unknown>) {
  return sql.join(
    Object.keys(object).map((k) => sql.identifier(k)),
    sql`, `,
  )
}
export async function put(
  cx: Connection,
  table: string,
  object: Record<string, unknown>,
  keys = ['owner', 'id'],
) {
  const updates = Object.keys(object).filter((k) => !keys.includes(k) && k !== 'createdAt')
  const conflict = updates.length
    ? sql`DO UPDATE SET ${sql.join(
        updates.map((k) => sql`${sql.identifier(k)} = excluded.${sql.identifier(k)}`),
        sql`, `,
      )}`
    : sql`DO NOTHING`
  await cx.execute(sql`INSERT INTO ${sql.identifier(table)} (${columns(object)}) VALUES (${sql.join(
    Object.values(object).map((v) => sql`${v}`),
    sql`, `,
  )})
    ON CONFLICT (${sql.join(
      keys.map((k) => sql.identifier(k)),
      sql`, `,
    )}) ${conflict}`)
}
