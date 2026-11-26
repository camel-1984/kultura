import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { assert, first, Problem } from '../server/data.js'
import {
  chronologyQuery, chronologySlice, getState, latestValues, saveChange, stateQuery, valuesQuery, weightHistory, weightQuery,
} from '../server/diary.js'
import { credentials, envelope } from '../server/validation.js'
import type { openDiary } from './db.js'

const deriveKey = promisify(scrypt)
const registration = credentials.extend({ password: z.string().min(12).max(256) })
const hashPassword = async (password: string, salt: string) =>
  (await deriveKey(password, salt, 64) as Buffer)
const respond = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })

export function createLocalApi(db: ReturnType<typeof openDiary>) {
  const cx = db.connection
  let pending = Promise.resolve()

  async function handle(request: Request, url: URL) {
    const account = await first<{ id: string; unlocked: number }>(cx, sql`SELECT id,unlocked FROM users`)
    const route = request.method + ' ' + url.pathname
    const query = Object.fromEntries(url.searchParams)
    const body = async () => {
      assert(request.headers.get('x-kultura-request') === '1', 403, 'Источник запроса отклонён.')
      const text = await request.text()
      assert(text.length <= 512 * 1024, 413, 'Запись слишком большая.')
      return JSON.parse(text) as unknown
    }
    switch (route) {
      case 'GET /api/session':
        return respond({ signedIn: Boolean(account?.unlocked), canRegister: !account })
      case 'POST /api/register': {
        assert(!account, 409, 'Владелец уже зарегистрирован.')
        const { username, password } = registration.parse(await body())
        const id = randomUUID()
        const salt = randomBytes(16).toString('hex')
        const key = await hashPassword(password, salt)
        await cx.execute(sql`INSERT INTO users (id,username,password_hash,unlocked)
          VALUES(${id},${username},${salt + ':' + key.toString('hex')},1)`)
        return respond({ ok: true })
      }
      case 'POST /api/login': {
        const { username, password } = credentials.parse(await body())
        const user = await first<{ id: string; username: string; password_hash: string }>(
          cx, sql`SELECT id,username,password_hash FROM users`,
        )
        assert(user, 401, 'Проверьте логин и пароль.')
        const [salt, hash] = user.password_hash.split(':')
        const key = await hashPassword(password, salt)
        assert(timingSafeEqual(key, Buffer.from(hash, 'hex')) && user.username === username, 401, 'Проверьте логин и пароль.')
        await cx.execute(sql`UPDATE users SET unlocked=1 WHERE id=${user.id}`)
        return respond({ ok: true })
      }
      case 'POST /api/logout':
        await body()
        if (account) await cx.execute(sql`UPDATE users SET unlocked=0 WHERE id=${account.id}`)
        return respond({ ok: true })
    }

    assert(account?.unlocked, 401, 'Войдите в аккаунт.')
    switch (route) {
      case 'GET /api/state':
        return respond(await getState(cx, account.id, stateQuery.parse(query)))
      case 'GET /api/chronology':
        return respond(await chronologySlice(cx, account.id, chronologyQuery.parse(query)))
      case 'GET /api/weight-history':
        return respond(await weightHistory(cx, account.id, weightQuery.parse(query)))
      case 'GET /api/latest-values':
        return respond(await latestValues(cx, account.id, valuesQuery.parse(query)))
      case 'POST /api/changes': {
        const change = envelope.parse(await body())
        return respond(await db.transaction((tx) => saveChange(tx, account.id, change)))
      }
      default:
        return respond({ message: 'Запрос не найден.' }, 404)
    }
  }

  return (request: Request, url: URL) => {
    const work = pending.then(() => handle(request, url)).catch((error: unknown) => {
      if (error instanceof Problem) return respond({ message: error.message }, error.statusCode)
      if (error instanceof z.ZodError || error instanceof SyntaxError)
        return respond({ message: 'Проверьте значения в форме.' }, 400)
      console.error('Локальный API', request.method, url.pathname, error instanceof Error ? error.message : 'Ошибка')
      return respond({ message: 'Не удалось выполнить запрос. Повторите попытку.' }, 500)
    })
    pending = work.then(() => undefined)
    return work
  }
}
