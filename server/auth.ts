import { randomBytes, createHash } from 'node:crypto'
import { hash, verify, Algorithm } from '@node-rs/argon2'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { db, first, assert, type Connection } from './db.js'
import { credentials } from './validation.js'

export const origin = new URL(process.env.APP_ORIGIN ?? 'http://localhost:5173').origin
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(32).toString('base64url')
const options = { algorithm: Algorithm.Argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 }
export const passwordHash = (value: string) => hash(value, options)
export async function issueSetup(openExisting = false) {
  const key = token()
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(180254)`)
    if (await first(tx, sql`SELECT id FROM users LIMIT 1`)) {
      assert(openExisting, 409, 'Владелец уже зарегистрирован.')
      return origin
    }
    await tx.execute(
      sql`INSERT INTO setup_links VALUES(true,${digest(key)},now()+interval '30 minutes') ON CONFLICT(singleton) DO UPDATE SET hash=excluded.hash,expires=excluded.expires`,
    )
    return origin + '/register#' + key
  })
}
async function session(cx: Connection, owner: string) {
  const key = token()
  await cx.execute(sql`DELETE FROM sessions WHERE expires<=now()`)
  await cx.execute(sql`INSERT INTO sessions VALUES(${digest(key)},${owner},now()+interval '30 days')`)
  return key
}
function cookie(reply: FastifyReply, key: string) {
  reply.setCookie('kultura_session', key, {
    path: '/',
    httpOnly: true,
    secure: origin.startsWith('https:'),
    sameSite: 'lax',
    maxAge: 30 * 86400,
  })
  return { ok: true }
}
export async function authRoutes(app: FastifyInstance) {
  const limit = { config: { rateLimit: { max: 12, timeWindow: '15 minutes' } } }
  app.post('/api/register', limit, async (req, reply) => {
    const body = credentials
      .extend({ token: z.string().length(43), password: z.string().min(12).max(256) })
      .parse(req.body)
    const key = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(180254)`)
      const link = await first(
        tx,
        sql`DELETE FROM setup_links WHERE hash=${digest(body.token)} AND expires>now() RETURNING singleton`,
      )
      assert(link, 403, 'Ссылка недействительна или истекла.')
      const user = await first<{ id: string }>(
        tx,
        sql`INSERT INTO users(username,password_hash) VALUES(${body.username},${await passwordHash(body.password)}) RETURNING id`,
      )
      return session(tx, user.id)
    })
    return cookie(reply, key)
  })
  app.post('/api/login', limit, async (req, reply) => {
    const body = credentials.parse(req.body)
    const key = await db.transaction(async (tx) => {
      const user = await first<{ id: string; password_hash: string; username: string }>(
        tx,
        sql`SELECT id,password_hash,username FROM users WHERE singleton FOR SHARE`,
      )
      assert(
        user && (await verify(user.password_hash, body.password)) && user.username === body.username,
        401,
        'Проверьте логин и пароль.',
      )
      return session(tx, user.id)
    })
    return cookie(reply, key)
  })
  app.post('/api/logout', async (req, reply) => {
    await db.execute(sql`DELETE FROM sessions WHERE hash=${digest(req.cookies.kultura_session ?? '')}`)
    reply.clearCookie('kultura_session', { path: '/' })
    return { ok: true }
  })
}
