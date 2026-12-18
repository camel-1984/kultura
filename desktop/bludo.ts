import { app, shell } from 'electron'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { basename, join, resolve } from 'node:path'
import { z } from 'zod'
import { assert, Problem } from '../server/data.js'
import type { GalleryResult, PhotoEntry, PhotoImport } from '../shared/bludo.js'
import { readBludoRecord, swiftEpoch, type bludoRecord } from './bludo-record.js'

type Record = z.infer<typeof bludoRecord>
type NativeRequest = {
  action: string; path?: string; offset?: number; identifier?: string
}
const require = createRequire(import.meta.url)
const validExtension = /\.(heic|heif|jpe?g|png)$/i
const photoHeaders = (format: 'jpeg' | 'png') => ({
  'Cache-Control': 'no-store', 'Content-Type': 'image/' + format, 'X-Content-Type-Options': 'nosniff',
})
const photoID = z.uuid()
const photoDate = z.iso.date()
const dateChange = z.strictObject({ id: photoID, date: photoDate })

function native(request: NativeRequest): Promise<Buffer<ArrayBuffer>> {
  const path = app.isPackaged
    ? resolve(process.resourcesPath, '..', 'Frameworks', 'bludo.node')
    : join(app.getAppPath(), 'bludo.node')
  return (require(path) as { request(json: string): Promise<Buffer<ArrayBuffer>> }).request(JSON.stringify(request))
}

async function nativeJSON<T>(request: NativeRequest): Promise<T> {
  return JSON.parse((await native(request)).toString()) as T
}

function localDay(milliseconds: number) {
  const date = new Date(milliseconds)
  return new Date(milliseconds - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function publicEntry(record: Record, ratio: number): PhotoEntry {
  return { id: record.id, addedAt: (record.addedAt + swiftEpoch) * 1000, ratio,
    date: record.date ?? localDay((record.addedAt + swiftEpoch) * 1000) }
}

export function createPhotoChoices() {
  const locations = new Map<string, string>()
  return {
    fileChoices(paths: string[]) {
      return [...new Set(paths.filter(Boolean))].map(path => {
        const id = randomUUID()
        locations.set(id, path)
        return { id, name: basename(path) }
      })
    },
    clear: () => locations.clear(),
    take(id: string) {
      const path = locations.get(id)
      assert(path, 404, 'Файл больше недоступен.')
      locations.delete(id)
      return path
    },
  }
}

export function createBludo(profile: string, library: 'bludo' | 'progress-photos', choices: ReturnType<typeof createPhotoChoices>) {
  const root = join(profile, library)
  const prefix = '/api/' + library
  const entries = join(root, 'Entries')
  const previews = join(root, 'Previews')
  const previewRequests = new Map<string, Promise<Buffer<ArrayBuffer>>>()
  const imageSizes = new Map<string, number>()
  let galleryOpening: Promise<GalleryResult> | undefined
  const galleryPreviews = new Set<Promise<unknown>>()
  let preparedList: {
    expires: number
    result: ReturnType<typeof list>
    previews: Map<string, ReturnType<typeof photoPreview>>
  } | undefined
  let pending = Promise.resolve()
  const newEntries = new Set<string>()
  let sessionRevision = 0

  function mutate<T>(work: () => Promise<T>) {
    const migrated = migrate()
    const result = pending.then(async () => {
      await migrated
      preparedList = undefined
      try { return await work() }
      finally { preparedList = undefined }
    })
    pending = result.then(() => undefined, () => undefined)
    return result
  }

  async function galleryThumbnail(identifier: string, signal: AbortSignal) {
    while (galleryPreviews.size >= 3) {
      signal.throwIfAborted()
      await Promise.race(galleryPreviews)
    }
    signal.throwIfAborted()
    const work = native({ action: 'galleryPreview', identifier })
    const slot = work.then(() => undefined, () => undefined)
    galleryPreviews.add(slot)
    try { return await work }
    finally { galleryPreviews.delete(slot) }
  }

  const imagePath = (record: Record) => join(entries, record.id, record.filename)
  const read = (id: string) => readBludoRecord(join(entries, id), id)
  async function writeRecord(record: Record) {
    const directory = join(entries, record.id)
    const stage = join(directory, '.metadata-' + randomUUID())
    try {
      await writeFile(stage, JSON.stringify(record), { mode: 0o600 })
      await rename(stage, join(directory, 'metadata.json'))
    } finally {
      await rm(stage, { force: true })
    }
  }

  async function migrateCaptions() {
    if (library !== 'bludo') return
    const ids = await entryIds()
    for (let start = 0; start < ids.length; start += 12) {
      const results = await Promise.allSettled(ids.slice(start, start + 12).map(async id => {
        const record = await read(id).catch(() => undefined)
        if (record && Object.hasOwn(record, 'caption')) {
          delete record.caption
          await writeRecord(record)
        }
      }))
      const failed = results.find(result => result.status === 'rejected')
      if (failed) throw failed.reason
    }
  }

  let migration: Promise<void> | undefined
  function migrate() {
    if (!migration) {
      migration = pending.then(migrateCaptions).catch(error => {
        migration = undefined
        throw error
      })
      pending = migration.then(() => undefined, () => undefined)
    }
    return migration
  }

  async function info(record: Record) {
    const old = imageSizes.get(record.id)
    if (old) return old
    const { ratio } = await nativeJSON<{ ratio: number }>({ action: 'info', path: imagePath(record) })
    imageSizes.set(record.id, ratio)
    return ratio
  }

  async function entryIds() {
    await mkdir(entries, { recursive: true, mode: 0o700 })
    return (await readdir(entries, { withFileTypes: true }))
      .filter(item => item.isDirectory() && photoID.safeParse(item.name).success).map(item => item.name)
  }

  async function list() {
    const ids = await entryIds()
    const result: ReturnType<typeof publicEntry>[] = []
    let unavailable = 0
    for (let start = 0; start < ids.length; start += 12) {
      for (const value of await Promise.allSettled(ids.slice(start, start + 12).map(async id => {
        const record = await read(id)
        return publicEntry(record, await info(record))
      }))) {
        if (value.status === 'fulfilled') result.push(value.value)
        else unavailable++
      }
    }
    result.sort((a, b) => b.date.localeCompare(a.date) || b.addedAt - a.addedAt || a.id.localeCompare(b.id))
    return { entries: result, unavailable }
  }

  async function photoPreview(id: string) {
    const previous = previewRequests.get(id)
    if (previous) return previous
    const generated = (async () => {
      const record = await read(id)
      const file = join(previews, id + '.png')
      const cached = await readFile(file).catch(() => null)
      if (cached) return cached
      await mkdir(previews, { recursive: true, mode: 0o700 })
      const image = await native({ action: 'preview', path: imagePath(record) })
      const stage = file + '.' + randomUUID()
      try {
        await writeFile(stage, image, { mode: 0o600 })
        await rename(stage, file)
      } finally {
        await rm(stage, { force: true })
      }
      return image
    })()
    previewRequests.set(id, generated)
    try { return await generated }
    finally { previewRequests.delete(id) }
  }

  async function importOne(source: { kind: 'file' | 'gallery'; id: string }, revision: number): Promise<PhotoImport> {
    const path = source.kind === 'file' ? choices.take(source.id) : undefined
    let name = path ? basename(path) : 'Фотография из галереи'
    let createdAt: number | undefined
    let stage: string | undefined
    try {
      await mkdir(entries, { recursive: true, mode: 0o700 })
      stage = await mkdtemp(join(entries, '.import-'))
      const original = join(stage, 'original')
      if (path) {
        if (!(await lstat(path)).isFile()) throw new Error('Выберите обычный файл с фотографией.')
        if (!validExtension.test(path)) throw new Error('Поддерживаются только HEIC/HEIF, JPEG и PNG.')
        await copyFile(path, original, constants.COPYFILE_EXCL)
      } else {
        const result = await nativeJSON<{ name: string; createdAt?: number }>({ action: 'galleryImport', identifier: source.id, path: original })
        name = result.name || name
        createdAt = result.createdAt
      }
      const { format, ratio, date } = await nativeJSON<{ format: string; ratio: number; date?: string }>({ action: 'validate', path: original })
      const now = Date.now()
      const record = { id: randomUUID().toUpperCase(), addedAt: now / 1000 - swiftEpoch, filename: 'photo.' + format,
        date: photoDate.safeParse(date).data ?? localDay(createdAt ?? now) }
      await rename(original, join(stage, record.filename))
      await writeFile(join(stage, 'metadata.json'), JSON.stringify(record), { mode: 0o600 })
      await rename(stage, join(entries, record.id))
      stage = undefined
      imageSizes.set(record.id, ratio)
      if (revision === sessionRevision) newEntries.add(record.id)
      return { entry: publicEntry(record, ratio), name }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      return { name, error: code === 'ENOSPC' ? 'На диске не хватает места.' :
        code ? 'Не удалось прочитать или сохранить файл.' :
          error instanceof Error ? error.message : 'Не удалось добавить фото.' }
    } finally {
      if (stage) await rm(stage, { recursive: true, force: true })
    }
  }

  async function save(changes: z.infer<typeof dateChange>[]) {
    assert(new Set(changes.map(change => change.id)).size === changes.length, 400, 'Снимок указан несколько раз.')
    for (const change of changes) assert(newEntries.has(change.id), 409, 'Дата доступна только при добавлении фотографии.')
    const updates = await Promise.all(changes.map(async change => {
      const old = await read(change.id)
      return { record: { ...old, date: change.date }, ratio: await info(old), changed: change.date !== old.date }
    }))
    for (const { record, changed } of updates) {
      if (changed) await writeRecord(record)
    }
    for (const { record } of updates) newEntries.delete(record.id)
    return updates.map(({ record, ratio }) => publicEntry(record, ratio))
  }

  return {
    migrate,
    reset() {
      preparedList = undefined
      sessionRevision++
      newEntries.clear()
    },
    async exportEntries() {
      await migrate()
      await pending
      const ids = await entryIds()
      const available: { date?: string; addedAt: number }[] = []
      for (let start = 0; start < ids.length; start += 12) {
        const result = await Promise.allSettled(ids.slice(start, start + 12).map(async id => {
          const record = await read(id)
          return { date: record.date, addedAt: (record.addedAt + swiftEpoch) * 1000 }
        }))
        available.push(...result.flatMap(item => item.status === 'fulfilled' ? [item.value] : []))
      }
      return { entries: available, unavailable: ids.length - available.length }
    },
    async handle(request: Request, url: URL, body: () => Promise<unknown>): Promise<unknown> {
      const id = url.searchParams.get('id')
      switch (request.method + ' ' + url.pathname.slice(prefix.length)) {
        case 'GET ': {
          const migrated = migrate()
          if (url.searchParams.has('prepare')) {
            const expires = Date.now() + 5000
            if (!preparedList || preparedList.expires < Date.now()) {
              const result = migrated.then(() => pending).then(list)
              const preparation = { expires, result, previews: new Map<string, ReturnType<typeof photoPreview>>() }
              preparedList = preparation
              setTimeout(() => {
                if (preparedList === preparation) preparedList = undefined
                preparation.previews.clear()
              }, 5000).unref()
              void result.then(({ entries }) => {
                if (preparedList !== preparation || request.signal.aborted) return
                for (const entry of entries.slice(0, library === 'bludo' ? 1 : 6)) {
                  const preview = photoPreview(entry.id)
                  preparation.previews.set(entry.id, preview)
                  void preview.catch(() => preparation.previews.delete(entry.id))
                }
              }, () => { if (preparedList === preparation) preparedList = undefined })
            }
            return { ok: true }
          }
          const preparation = preparedList
          if (preparation && preparation.expires >= Date.now()) return preparation.result
          return migrated.then(() => pending).then(list)
        }
        case 'GET /preview': {
          const key = photoID.parse(id)
          const prepared = preparedList?.previews.get(key)
          preparedList?.previews.delete(key)
          return new Response(await (prepared ?? photoPreview(key)), { headers: photoHeaders('png') })
        }
        case 'GET /gallery': {
          const offset = z.coerce.number().int().min(0).max(5000000).parse(url.searchParams.get('offset') ?? '0')
          if (offset) return nativeJSON<GalleryResult>({ action: 'gallery', offset })
          galleryOpening ??= nativeJSON<GalleryResult>({ action: 'gallery', offset }).finally(() => { galleryOpening = undefined })
          return galleryOpening
        }
        case 'GET /gallery-preview': {
          try {
            return new Response(await galleryThumbnail(z.string().max(300).parse(id), request.signal),
              { headers: photoHeaders('jpeg') })
          } catch {
            return new Response(null, { status: 404 })
          }
        }
        case 'POST /import': {
          const sourceSchema = z.strictObject({ kind: z.enum(['file', 'gallery']), id: z.string().min(1).max(300) })
          const revision = sessionRevision
          const source = sourceSchema.parse(await body())
          return mutate(() => importOne(source, revision))
        }
        case 'POST /dates': {
          const changes = z.array(dateChange).min(1).max(1000).parse(await body())
          return mutate(() => save(changes))
        }
        case 'POST /trash': {
          const { id } = z.strictObject({ id: photoID }).parse(await body())
          return mutate(async () => {
            await read(id)
            await previewRequests.get(id)?.catch(() => undefined)
            const directory = join(entries, id)
            await shell.trashItem(directory)
            newEntries.delete(id)
            imageSizes.delete(id)
            await rm(join(previews, id + '.png'), { force: true }).catch(() => undefined)
            return { ok: true }
          })
        }
        default:
          throw new Problem(404, 'Запрос не найден.')
      }
    },
  }
}
