import { createApp } from './app.js'
import { migrateDb, pool } from './db.js'

await migrateDb()
const app = await createApp()
await app.listen({ port: Number(process.env.API_PORT ?? 3001), host: process.env.API_HOST ?? '127.0.0.1' })
console.log('API запущен')
async function stop() {
  await app.close()
  await pool.end()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
