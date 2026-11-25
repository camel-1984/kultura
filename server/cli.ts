import { sql } from 'drizzle-orm'
import { db, migrateDb, pool, assert } from './db.js'
import { issueSetup, passwordHash } from './auth.js'
try {
  await migrateDb()
  switch (process.argv[2]) {
    case 'setup':
    case 'open':
      console.log(await issueSetup(process.argv[2] === 'open'))
      break
    case 'reset-password': {
      if (process.stdin.isTTY) throw new Error('Передайте новый пароль через stdin.')
      const chunks = []
      for await (const chunk of process.stdin) chunks.push(chunk)
      const password = Buffer.concat(chunks)
        .toString()
        .replace(/\r?\n$/, '')
      assert(
        password.length >= 12 && password.length <= 256,
        400,
        'Пароль должен содержать от 12 до 256 символов.',
      )
      const encoded = await passwordHash(password)
      await db.transaction(async (tx) => {
        const users = await tx.execute(
          sql`UPDATE users SET password_hash=${encoded} WHERE singleton RETURNING id`,
        )
        assert(users.rowCount === 1, 404, 'Аккаунт ещё не создан.')
        await tx.execute(sql`DELETE FROM sessions`)
      })
      console.log('Пароль изменён, сессии отозваны.')
      break
    }
    case 'migrate':
      break
    default:
      throw new Error('Команды: open, setup, reset-password, migrate')
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Ошибка команды')
  process.exitCode = 1
} finally {
  await pool.end()
}
