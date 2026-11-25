import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db, first, rows, Problem, assert } from './db.js'
import { authRoutes, digest, origin } from './auth.js'
import { envelope, date } from './validation.js'
import { readDiary, state } from './read.js'
import type { WeightPoint } from '../shared/model.js'
import { changeDiary } from './write.js'

export async function createApp() {
  const app = Fastify({
    bodyLimit: 25 * 1024 * 1024,
    trustProxy: (_address, hop) => hop === 0,
    logger: false,
  })
  await app.register(cookie)
  await app.register(rateLimit, { global: false })
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff')
    if (req.method !== 'GET' && req.method !== 'HEAD')
      assert(
        req.headers.origin === origin && req.headers['x-kultura-request'] === '1',
        403,
        'Источник запроса отклонён.',
      )
  })
  app.setErrorHandler((err, req, reply) => {
    const e = err as Error & { statusCode?: number; code?: string; cause?: { code?: string } }
    const code = e.cause?.code ?? e.code
    if (err instanceof z.ZodError) {
      const path = err.issues[0]?.path ?? []
      let message = 'Проверьте значения в форме.'
      if (path.includes('backup'))
        message = 'Не удалось прочитать копию. Проверьте версию формата, даты и значения записей.'
      if (path.includes('token')) message = 'Откройте одноразовую ссылку первичной настройки.'
      if (path.includes('password')) message = 'Проверьте длину пароля.'
      return reply.code(400).send({ message })
    }
    if (err instanceof Problem) return reply.code(err.statusCode).send({ message: err.message })
    if (code === '23P01')
      return reply
        .code(409)
        .send({ message: 'Период пересекается с другим. Проверьте даты или завершите предыдущий период.' })
    if (code?.startsWith('23'))
      return reply.code(400).send({ message: 'Проверьте даты, значения и связи записей.' })
    if (e.statusCode && e.statusCode < 500)
      return reply.code(e.statusCode).send({
        message: e.statusCode === 429 ? 'Слишком много попыток. Попробуйте позже.' : 'Некорректный запрос.',
      })
    console.error('API', req.id, req.routeOptions.url, e.name, code ?? 'unknown')
    return reply.code(500).send({ message: 'Не удалось выполнить запрос. Повторите попытку.' })
  })
  app.get('/api/health', async () => {
    await db.execute(sql`SELECT 1`)
    return { ok: true }
  })
  await authRoutes(app)
  app.get('/api/session', async (req) => ({
    signedIn: Boolean(
      await first(
        db,
        sql`SELECT owner FROM sessions WHERE hash=${digest(req.cookies.kultura_session ?? '')} AND expires>now()`,
      ),
    ),
  }))
  await app.register(
    async (privateApi) => {
      privateApi.decorateRequest('owner', '')
      privateApi.addHook('preHandler', async (req) => {
        const user = await first<{ owner: string }>(
          db,
          sql`SELECT owner FROM sessions WHERE hash=${digest(req.cookies.kultura_session ?? '')} AND expires>now()`,
        )
        assert(user, 401, 'Войдите в аккаунт.')
        req.owner = user.owner
      })
      privateApi.get('/state', async (req) => {
        const range = z
          .union([
            z.strictObject({}),
            z
              .strictObject({
                from: date,
                to: date,
                program: z.string().max(64).optional(),
                version: z.uuid().optional(),
              })
              .refine((r) => r.from <= r.to),
          ])
          .parse(req.query)
        return db.transaction(
          (tx) =>
            state(
              tx,
              req.owner,
              range.from
                ? { from: range.from, to: range.to, program: range.program, version: range.version }
                : undefined,
            ),
          { isolationLevel: 'repeatable read', accessMode: 'read only' },
        )
      })
      privateApi.get('/weight-history', async (req) => {
        const { to } = z.strictObject({ to: date }).parse(req.query)
        return rows<WeightPoint>(
          db,
          sql`
          SELECT DISTINCT ON (m.date) m.date::text AS date, v.value AS weight
          FROM measurements m
          JOIN measurement_values v ON (v.owner, v.series) = (m.owner, m.id)
          WHERE m.owner = ${req.owner} AND m.date <= ${to} AND v.metric = 'weight'
          ORDER BY m.date, m."createdAt" DESC, m.id DESC
        `,
        )
      })
      privateApi.get('/latest-values', async (req) => {
        const { on, exclude } = z.strictObject({ on: date, exclude: z.uuid().optional() }).parse(req.query)
        const found =
          await db.execute(sql`SELECT DISTINCT ON(v.metric) v.metric,v.value FROM measurements m JOIN measurement_values v ON (m.owner,m.id)=(v.owner,v.series)
        WHERE m.owner=${req.owner} AND m.date<=${on} AND (${exclude ?? null}::uuid IS NULL OR m.id<>${exclude ?? null}::uuid) ORDER BY v.metric,m.date DESC,m."createdAt" DESC,m.id DESC`)
        return Object.fromEntries(found.rows.map((r) => [r.metric, r.value]))
      })
      privateApi.get('/backup', async (req, reply) => {
        const data = await db.transaction((tx) => readDiary(tx, req.owner), {
          isolationLevel: 'repeatable read',
          accessMode: 'read only',
        })
        assert(data.profile, 409, 'Сначала заполните профиль.')
        reply.header('Content-Disposition', 'attachment; filename="kultura-backup.json"')
        return { format: 'kultura', version: 1, data }
      })
      privateApi.post('/changes', async (req) => {
        const body = envelope.parse(req.body)
        const owner = req.owner
        return db.transaction(async (tx) => {
          const account = await first<{ revision: number }>(
            tx,
            sql`SELECT revision FROM users WHERE id=${owner} FOR UPDATE`,
          )
          const fingerprint = digest(JSON.stringify(body.change))
          const receipt = await first(
            tx,
            sql`SELECT digest FROM receipts WHERE owner=${owner} AND id=${body.requestId}`,
          )
          if (receipt) {
            assert(receipt.digest === fingerprint, 409, 'Этот запрос уже использован.')
            return { revision: account.revision }
          }
          assert(
            body.revision === account.revision,
            409,
            'Данные изменились на другом устройстве. Проверьте изменения и сохраните ещё раз.',
          )
          await changeDiary(tx, owner, body.change)
          await tx.execute(sql`INSERT INTO receipts VALUES(${owner},${body.requestId},${fingerprint})`)
          await tx.execute(sql`UPDATE users SET revision=revision+1 WHERE id=${owner}`)
          return { revision: account.revision + 1 }
        })
      })
    },
    { prefix: '/api' },
  )
  return app
}
declare module 'fastify' {
  interface FastifyRequest {
    owner: string
  }
}
