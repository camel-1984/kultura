import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'

const project = 'kultura-qa-' + randomBytes(5).toString('hex')
async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}
export async function withStack(test) {
  const port = await freePort(),
    origin = 'http://127.0.0.1:' + port
  const env = {
    ...process.env,
    POSTGRES_PASSWORD: randomBytes(32).toString('hex'),
    APP_ORIGIN: origin,
    LOCAL_PORT: String(port),
  }
  const compose = (...args) =>
    execFileSync('docker', ['compose', '-p', project, ...args], {
      env,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 8 * 1024 * 1024,
    })
  try {
    compose('up', '-d', '--build', '--wait', '--wait-timeout', '120')
    const owner = (command) => compose('exec', '-T', 'api', 'node', 'dist-api/server/cli.js', command).trim()
    const setup = owner('open')
    await test({ origin, setup, compose, env, project })
  } finally {
    compose('down', '-v', '--remove-orphans', '--rmi', 'local')
  }
}
