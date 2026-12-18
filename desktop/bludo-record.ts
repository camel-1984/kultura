import { readFile, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

export const bludoRecord = z.object({
  id: z.uuid(),
  caption: z.string().nullable().optional(),
  date: z.iso.date().optional(),
  addedAt: z.number().refine(seconds => Number.isFinite(new Date((seconds + 978307200) * 1000).getTime())),
  filename: z.string().regex(/^photo\.(jpg|jpeg|png|heic|heif)$/i),
})

export const swiftEpoch = 978307200

export async function readBludoRecord(directory: string, id: string) {
  if (!(await lstat(directory)).isDirectory()) throw new Error('Запись не является папкой.')
  const metadata = join(directory, 'metadata.json')
  if (!(await lstat(metadata)).isFile()) throw new Error('Метаданные не являются обычным файлом.')
  const record = bludoRecord.parse(JSON.parse(await readFile(metadata, 'utf8')))
  if (record.id !== id || !(await lstat(join(directory, record.filename))).isFile()) {
    throw new Error('Нарушен формат записи «Блюда».')
  }
  return record
}
