import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db, first, Problem, assert } from './db.js'
import { authRoutes, digest, origin } from './auth.js'
import { envelope, validationFields } from './validation.js'
import { chronologyQuery, chronologySlice, getState, latestValues, ratingHistory, saveChange, stateQuery, valuesQuery, weightHistory, weightQuery } from './diary.js'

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
      if (path.includes('token')) message = 'Откройте одноразовую ссылку первичной настройки.'
      if (path.includes('password')) message = 'Проверьте длину пароля.'
      return reply.code(400).send({ message, fields: validationFields(err) })
    }
    if (err instanceof Problem) return reply.code(err.statusCode).send({ message: err.message, fields: err.fields })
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
        const range = stateQuery.parse(req.query)
        return db.transaction(
          (tx) => getState(tx, req.owner, range),
          { isolationLevel: 'repeatable read', accessMode: 'read only' },
        )
      })
      privateApi.get('/chronology', async (req) => {
        const range = chronologyQuery.parse(req.query)
        return db.transaction((tx) => chronologySlice(tx, req.owner, range),
          { isolationLevel: 'repeatable read', accessMode: 'read only' })
      })
      privateApi.get('/weight-history', async (req) => weightHistory(db, req.owner, weightQuery.parse(req.query)))
      privateApi.get('/rating-history', async (req) => ratingHistory(db, req.owner, weightQuery.parse(req.query)))
      privateApi.get('/latest-values', async (req) => latestValues(db, req.owner, valuesQuery.parse(req.query)))
      privateApi.post('/changes', async (req) => {
        const body = envelope.parse(req.body)
        return db.transaction((tx) => saveChange(tx, req.owner, body, sql`FOR UPDATE`))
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
