import { sql, type SQL } from 'drizzle-orm'

export const programContinuesOn = (date: string) =>
  sql`("end" IS NULL OR "end">${date} OR ("end"=${date} AND NOT "endExclusive"))`

export type Connection = {
  execute(query: SQL): Promise<{ rows: Record<string, unknown>[] }>
}
export const rows = async <T = Record<string, unknown>>(cx: Connection, query: SQL) =>
  (await cx.execute(query)).rows as T[]
export const first = async <T = Record<string, unknown>>(cx: Connection, query: SQL) =>
  (await rows<T>(cx, query))[0]

export class Problem extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public fields?: string[],
  ) {
    super(message)
  }
}
export function assert(ok: unknown, status: number, message: string, fields?: string[]): asserts ok {
  if (!ok) throw new Problem(status, message, fields)
}
function columns(object: Record<string, unknown>) {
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
