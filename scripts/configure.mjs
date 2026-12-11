import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const url = new URL(process.argv[2] || 'http://localhost:4176')
const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
if (!local || url.protocol !== 'http:' || url.origin !== url.href.replace(/\/$/, ''))
  throw new Error('Для локального адреса укажите http://localhost и порт.')
const password = randomBytes(32).toString('hex')
const lines = [
  'POSTGRES_PASSWORD=' + password,
  'APP_ORIGIN=' + url.origin,
  'LOCAL_PORT=' + (url.port || 80),
  'DATABASE_URL=postgres://kultura:' + password + '@127.0.0.1:55432/kultura',
]
writeFileSync('.env', lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
console.log('Создан .env для ' + url.origin)
