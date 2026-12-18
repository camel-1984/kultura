import { execFile } from 'node:child_process'
import { access, copyFile, mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const inputs = ['desktop/native/bludo.swift', 'desktop/native/bludo.cc', 'scripts/build-bludo-native.mjs']

export async function buildBludoNative(output) {
  if (process.platform !== 'darwin') return
  const previous = await stat(output).catch(() => null)
  if (previous && (await Promise.all(inputs.map(path => stat(path)))).every(file => file.mtimeMs < previous.mtimeMs)) return
  const headers = resolve(process.env.npm_config_nodedir || join(dirname(process.execPath), '..'), 'include/node')
  await access(join(headers, 'node_api.h')).catch(() => {
    throw new Error('Для сборки «Блюда» нужны заголовки Node.js. Укажите каталог Node через npm_config_nodedir.')
  })
  const target = process.arch === 'arm64' ? 'arm64-apple-macos13.0' : 'x86_64-apple-macos13.0'
  const temp = await mkdtemp(join(tmpdir(), 'kultura-native-'))
  const swift = join(temp, 'bludo-swift.o')
  const addon = join(temp, 'bludo-addon.o')
  const binary = join(temp, 'bludo.node')
  const exec = (...args) => run('/usr/bin/xcrun', args)
  try {
    await Promise.all([
      exec('swiftc', '-parse-as-library', '-O', '-target', target, '-module-cache-path', join(temp, 'modules'),
        '-emit-object', inputs[0], '-o', swift),
      exec('clang++', '-std=c++17', '-O2', '-target', target, '-I', headers, '-c', inputs[1], '-o', addon),
    ])
    await exec('swiftc', '-emit-library', '-target', target, swift, addon, '-Xlinker', '-undefined',
      '-Xlinker', 'dynamic_lookup', '-Xlinker', '-rpath', '-Xlinker', '/usr/lib/swift', '-o', binary)
    await mkdir(dirname(output), { recursive: true })
    await copyFile(binary, output)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
