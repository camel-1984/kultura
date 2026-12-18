import { createHash } from 'node:crypto'
import { createReadStream, constants } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readBludoRecord, bludoRecord } from '../desktop/bludo-record.ts'

async function digest(path) {
  const hash = createHash('sha256')
  for await (const part of createReadStream(path)) hash.update(part)
  return hash.digest('hex')
}

const same = (left, right) => left.id === right.id && left.addedAt === right.addedAt &&
  left.filename === right.filename && left.date === right.date

const within = (root, candidate) => {
  const path = relative(root, candidate)
  return !path || !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)
}

async function locationExists(path) {
  try { await lstat(path); return true }
  catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function importBludo(sourcePath, profilePath) {
  const source = await realpath(sourcePath)
  const profile = await realpath(profilePath)
  const destination = join(profile, 'bludo', 'Entries')
  if (within(source, destination) || within(destination, source)) {
    throw new Error('Источник и папка назначения фотодневника должны быть разными.')
  }
  for (const directory of [join(profile, 'bludo'), destination]) {
    await mkdir(directory, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error })
    if (!(await lstat(directory)).isDirectory()) throw new Error('Папка назначения должна быть обычным каталогом.')
  }
  const report = { imported: 0, existing: 0, issues: [] }
  for (const candidate of await readdir(source, { withFileTypes: true })) {
    if (candidate.name.startsWith('.')) continue
    const input = join(source, candidate.name)
    const output = join(destination, candidate.name)
    let stage
    try {
      if (!candidate.isDirectory() || !bludoRecord.shape.id.safeParse(candidate.name).success) {
        throw new Error('Неизвестный формат записи.')
      }
      const original = await readBludoRecord(input, candidate.name)
      const originalHash = await digest(join(input, original.filename))
      if (await locationExists(output)) {
        const previous = await readBludoRecord(output, candidate.name)
        if (!same(original, previous) || originalHash !== await digest(join(output, previous.filename))) {
          throw new Error('Запись уже существует и отличается от источника.')
        }
        report.existing++
        continue
      }
      stage = await mkdtemp(join(destination, '.import-'))
      await copyFile(join(input, original.filename), join(stage, original.filename), constants.COPYFILE_EXCL)
      const { caption, ...record } = original
      await writeFile(join(stage, 'metadata.json'), JSON.stringify(record), { mode: 0o600, flag: 'wx' })
      const copied = await readBludoRecord(stage, candidate.name)
      if (!same(original, copied) || !same(original, await readBludoRecord(input, candidate.name)) ||
          originalHash !== await digest(join(stage, original.filename)) ||
          originalHash !== await digest(join(input, original.filename))) {
        throw new Error('Источник изменился во время копирования или копия не прошла сверку.')
      }
      await rename(stage, output)
      report.imported++
    } catch (error) {
      report.issues.push({ entry: candidate.name, message: error.message })
    } finally {
      if (stage) await rm(stage, { recursive: true, force: true })
    }
  }
  return report
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [source, profile] = process.argv.slice(2)
  if (!source || !profile) throw new Error('Укажите папку Entries и профиль «Культуры».')
  const report = await importBludo(source, profile)
  console.log(JSON.stringify(report, null, 2))
  if (report.issues.length) process.exitCode = 1
}
