import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { assert, first, Problem } from '../server/data.js'
import {
  chronologyQuery, chronologySlice, getState, ratingHistory, saveChange, stateQuery, weightHistory, weightQuery,
} from '../server/diary.js'
import { credentials, envelope, validationFields } from '../server/validation.js'
import { PRIVATE_NOTE_MAX_LENGTH, zonedDate } from '../shared/model.js'
import { readTrainingStatistics } from './training-statistics.js'
import { createPrivateNotes } from './private-notes.js'
import { createBludo, createPhotoChoices } from './bludo.js'
import { exportBounds, exportDiary } from './diary-export.js'
import type { openDiary } from './db.js'

const deriveKey = promisify(scrypt)
const registration = credentials.extend({ password: z.string().min(12).max(256) })
const hashPassword = async (password: string, salt: string) =>
  (await deriveKey(password, salt, 64) as Buffer)
const respond = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
const isPhotoRoute = (pathname: string) => /^\/api\/(bludo|progress-photos)(\/|$)/.test(pathname)

export function createLocalApi(db: ReturnType<typeof openDiary>, profile: string) {
  const cx = db.connection
  let pending = Promise.resolve()
  const privateNotes = createPrivateNotes(cx)
  const choices = createPhotoChoices()
  const bludo = createBludo(profile, 'bludo', choices)
  const progressPhotos = createBludo(profile, 'progress-photos', choices)
  let nextUnlock = 0
  async function photoLibraries() {
    const [food, pose] = await Promise.all([bludo.exportEntries(), progressPhotos.exportEntries()])
    return { bludo: food, pose }
  }

  let preparedPhotos: ReturnType<typeof photoLibraries> | undefined

  async function notesAccess(owner: string) {
    const configured = Boolean(await first(cx, sql`SELECT 1 FROM private_note_credentials WHERE owner=${owner}`))
    const hasLegacy = !configured && Boolean(await first(cx, sql`SELECT 1 FROM private_notes WHERE owner=${owner} LIMIT 1`))
    return { configured, hasLegacy }
  }
  async function verifyPrivateNotesPassword(owner: string, password: string) {
    assert(Date.now() >= nextUnlock, 429, 'Подождите немного перед следующей попыткой.')
    const saved = await first<{ salt: string; verifier: string }>(
      cx, sql`SELECT salt,verifier FROM private_note_credentials WHERE owner=${owner}`)
    assert(saved, 409, 'Сначала задайте пароль для записей.')
    const derived = await hashPassword(password, 'private-notes-v2:' + saved.salt)
    try {
      if (!timingSafeEqual(derived.subarray(0, 32), Buffer.from(saved.verifier, 'hex'))) {
        nextUnlock = Date.now() + 1000
        throw new Problem(403, 'Неверный пароль.', ['password'])
      }
      return Buffer.from(derived.subarray(32))
    } finally {
      derived.fill(0)
    }
  }

  async function handle(request: Request, url: URL) {
    if (request.method === 'GET' && request.signal.aborted) return new Response(null, { status: 499 })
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
      case 'GET /api/bootstrap':
        return account?.unlocked
          ? respond({ signedIn: true, state: await getState(cx, account.id, {}) })
          : respond({ signedIn: false, canRegister: !account })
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
        assert(user, 401, 'Проверьте логин и пароль.', ['username', 'password'])
        const [salt, hash] = user.password_hash.split(':')
        const key = await hashPassword(password, salt)
        assert(timingSafeEqual(key, Buffer.from(hash, 'hex')) && user.username === username, 401, 'Проверьте логин и пароль.', ['username', 'password'])
        await cx.execute(sql`UPDATE users SET unlocked=1 WHERE id=${user.id}`)
        return respond({ ok: true })
      }
      case 'POST /api/logout':
        await body()
        privateNotes.lock()
        preparedPhotos = undefined
        choices.clear()
        bludo.reset()
        progressPhotos.reset()
        if (account) await cx.execute(sql`UPDATE users SET unlocked=0 WHERE id=${account.id}`)
        return respond({ ok: true })
    }

    assert(account?.unlocked, 401, 'Войдите в аккаунт.')
    if (isPhotoRoute(url.pathname)) {
      const library = url.pathname.startsWith('/api/bludo') ? bludo : progressPhotos
      try {
        const result = await library.handle(request, url, body)
        return result instanceof Response ? result : respond(result)
      } finally {
        if (request.method !== 'GET') preparedPhotos = undefined
      }
    }
    switch (route) {
      case 'GET /api/private-notes': {
        const { configured, hasLegacy } = await notesAccess(account.id)
        return respond({ entries: await privateNotes.list(account.id), configured, hasLegacy })
      }
      case 'POST /api/private-notes/setup': {
        const { password, previousPassword, exportOnly } = z.strictObject({
          exportOnly: z.boolean().optional(),
          password: z.string().min(4).max(256), previousPassword: credentials.shape.password.optional(),
        }).parse(await body())
        assert(Date.now() >= nextUnlock, 429, 'Подождите немного перед следующей попыткой.')
        const salt = randomBytes(32).toString('hex')
        const derived = await hashPassword(password, 'private-notes-v2:' + salt)
        try {
          await db.transaction(async (tx) => {
            assert(!await first(tx, sql`SELECT 1 FROM private_note_credentials WHERE owner=${account.id}`),
              409, 'Пароль для записей уже задан.')
            const notes = createPrivateNotes(tx)
            try {
              if (await first(tx, sql`SELECT 1 FROM private_notes WHERE owner=${account.id} LIMIT 1`)) {
                const user = await first<{ password_hash: string }>(tx, sql`SELECT password_hash FROM users WHERE id=${account.id}`)
                const [oldSalt, oldHash] = user.password_hash.split(':')
                assert(previousPassword, 400, 'Введите пароль аккаунта, чтобы перенести существующие записи.')
                const oldCheck = await hashPassword(previousPassword, oldSalt)
                if (!timingSafeEqual(oldCheck, Buffer.from(oldHash, 'hex'))) {
                  nextUnlock = Date.now() + 1000
                  throw new Problem(403, 'Неверный пароль аккаунта.', ['previousPassword'])
                }
                notes.unlock(await deriveKey(previousPassword, 'private-notes:' + oldSalt, 32) as Buffer)
                const entries = await notes.list(account.id)
                notes.unlock(Buffer.from(derived.subarray(32)))
                for (const entry of entries ?? []) await notes.save(account.id, entry)
              }
              await tx.execute(sql`INSERT INTO private_note_credentials (owner,salt,verifier)
                VALUES (${account.id},${salt},${derived.subarray(0, 32).toString('hex')})`)
            } finally {
              notes.lock()
            }
          })
          if (exportOnly) return respond({ ok: true })
          privateNotes.unlock(Buffer.from(derived.subarray(32)))
        } finally {
          derived.fill(0)
        }
        return respond({ entries: await privateNotes.list(account.id) })
      }
      case 'POST /api/private-notes/unlock': {
        const { password } = z.strictObject({ password: credentials.shape.password }).parse(await body())
        privateNotes.unlock(await verifyPrivateNotesPassword(account.id, password))
        return respond({ entries: await privateNotes.list(account.id) })
      }
      case 'POST /api/diary-export/verify': {
        const { password } = z.strictObject({ password: credentials.shape.password.optional() }).parse(await body())
        if (!privateNotes.unlocked) {
          if (password === undefined) return respond({ requiresPassword: true, ...await notesAccess(account.id) })
          const key = await verifyPrivateNotesPassword(account.id, password)
          key.fill(0)
        }
        const photos = photoLibraries()
        preparedPhotos = photos
        const { from, to } = await exportBounds(cx, account.id, await photos)
        return respond({ from, to })
      }
      case 'POST /api/diary-export': {
        const { password, from, to } = z.strictObject({ password: credentials.shape.password.optional(),
          from: z.iso.date(), to: z.iso.date() }).parse(await body())
        assert(from <= to, 400, 'Проверьте период.', ['to'])
        const notes = privateNotes.unlocked ? privateNotes : createPrivateNotes(cx)
        if (notes !== privateNotes) {
          assert(password !== undefined, 403, 'Введите пароль.')
          notes.unlock(await verifyPrivateNotesPassword(account.id, password))
        }
        try {
          const snapshot = preparedPhotos
          preparedPhotos = undefined
          const photos = await (snapshot ?? photoLibraries())
          const bounds = await exportBounds(cx, account.id, photos)
          assert(from >= bounds.from && to <= bounds.to, 400, 'Проверьте период.')
          return respond({ markdown: await exportDiary(cx, account.id,
            { from, to, fullHistory: from !== to && from === bounds.from && to === bounds.to },
            (await notes.list(account.id, { from, to }))!, photos, bounds.zone) })
        } finally {
          if (notes !== privateNotes) notes.lock()
        }
      }
      case 'POST /api/private-notes/lock':
        await body()
        privateNotes.lock()
        return respond({ ok: true })
      case 'POST /api/private-notes/save': {
        const note = z.strictObject({
          id: z.uuid(), date: z.iso.date(), note: z.string().trim().min(1).max(PRIVATE_NOTE_MAX_LENGTH),
        }).parse(await body())
        const profile = await first<{ diaryStartedOn: string; zone: string }>(cx,
          sql`SELECT "diaryStartedOn",zone FROM profiles WHERE owner=${account.id}`)
        assert(profile, 409, 'Сначала заполните профиль.')
        assert(note.date >= profile.diaryStartedOn && note.date <= zonedDate(profile.zone),
          400, 'Дата вне диапазона дневника.', ['date'])
        return respond({ entry: await privateNotes.save(account.id, note) })
      }
      case 'POST /api/private-notes/remove': {
        const { id } = z.strictObject({ id: z.uuid() }).parse(await body())
        await privateNotes.remove(account.id, id)
        return respond({ ok: true })
      }
      case 'GET /api/training-statistics':
        return respond(await readTrainingStatistics(cx, account.id))
      case 'GET /api/state':
        return respond(await getState(cx, account.id, stateQuery.parse(query)))
      case 'GET /api/chronology':
        return respond(await chronologySlice(cx, account.id, chronologyQuery.parse(query)))
      case 'GET /api/weight-history':
        return respond(await weightHistory(cx, account.id, weightQuery.parse(query)))
      case 'GET /api/rating-history':
        return respond(await ratingHistory(cx, account.id, weightQuery.parse(query)))
      case 'POST /api/changes': {
        const change = envelope.parse(await body())
        return respond(await db.transaction((tx) => saveChange(tx, account.id, change)))
      }
      default:
        return respond({ message: 'Запрос не найден.' }, 404)
    }
  }

  const route = (request: Request, url: URL) => {
    const photos = isPhotoRoute(url.pathname)
    const work = pending.then(() => handle(request, url)).catch((error: unknown) => {
      if (error instanceof Problem) return respond({ message: error.message, fields: error.fields }, error.statusCode)
      if (error instanceof z.ZodError)
        return respond({ message: 'Проверьте значения в форме.', fields: validationFields(error) }, 400)
      if (error instanceof SyntaxError)
        return respond({ message: 'Проверьте значения в форме.' }, 400)
      console.error('Локальный API', request.method, url.pathname, error instanceof Error ? error.message : 'Ошибка')
      return respond({ message: 'Не удалось выполнить запрос. Повторите попытку.' }, 500)
    })
    if (!photos) pending = work.then(() => undefined)
    return work
  }
  return {
    route,
    preparePhotoStorage: bludo.migrate,
    async photoDrop(paths: unknown) {
      await pending
      if (!await first(cx, sql`SELECT id FROM users WHERE unlocked=1`)) return []
      return choices.fileChoices(z.array(z.string().max(4096)).max(1000).parse(paths))
    },
    lockPrivateNotes() {
      pending = pending.then(() => privateNotes.lock())
    },
  }
}
