import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { assert, first, rows, type Connection } from '../server/data.js'
import type { PrivateNote } from '../shared/model.js'

export function createPrivateNotes(cx: Connection) {
  let key: Buffer | undefined

  function lock() {
    key?.fill(0)
    key = undefined
  }

  return {
    get unlocked() { return key !== undefined },
    lock,
    unlock(nextKey: Buffer) {
      lock()
      key = nextKey
    },
    async list(owner: string, range?: { from: string; to: string }) {
      const unlocked = key
      if (!unlocked) return null
      const entries = await rows<{ id: string; date: string; createdAt: string | null; ciphertext: string }>(cx,
        sql`SELECT id,date,"createdAt",ciphertext FROM private_notes WHERE owner=${owner}
          ${range
            ? sql`AND date BETWEEN ${range.from} AND ${range.to} ORDER BY date,"createdAt",rowid`
            : sql`ORDER BY date DESC,"createdAt" DESC,rowid DESC`}`)
      return entries.map(({ id, date, createdAt, ciphertext }): PrivateNote => {
        const [iv, tag, body] = ciphertext.split(':').map((part) => Buffer.from(part, 'base64'))
        const decipher = createDecipheriv('aes-256-gcm', unlocked, iv)
        decipher.setAAD(Buffer.from(JSON.stringify([owner, id, date])))
        decipher.setAuthTag(tag)
        return { id, date, createdAt, note: Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8') }
      })
    },
    async save(owner: string, { id, date, note }: Omit<PrivateNote, 'createdAt'>) {
      assert(key, 403, 'Откройте записи.')
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(Buffer.from(JSON.stringify([owner, id, date])))
      const body = Buffer.concat([cipher.update(note, 'utf8'), cipher.final()])
      const ciphertext = [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64')).join(':')
      const saved = await first<{ createdAt: string | null }>(cx, sql`INSERT INTO private_notes(owner,id,date,ciphertext,"createdAt")
        VALUES(${owner},${id},${date},${ciphertext},${new Date().toISOString()})
        ON CONFLICT(owner,id) DO UPDATE SET date=excluded.date,ciphertext=excluded.ciphertext RETURNING "createdAt"`)
      return { id, date, note, createdAt: saved!.createdAt }
    },
    async remove(owner: string, id: string) {
      assert(key, 403, 'Откройте записи.')
      await cx.execute(sql`DELETE FROM private_notes WHERE owner=${owner} AND id=${id}`)
    },
  }
}
