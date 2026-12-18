import { copyFile, cp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'esbuild'
import { build as buildRenderer } from 'vite'
import { buildBludoNative } from './build-bludo-native.mjs'

const out = 'dist-desktop'
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const migrations = join(out, 'migrations')

await Promise.all([
  buildBludoNative(join(out, 'bludo.node')),
  buildRenderer({ build: { outDir: join(out, 'renderer') } }),
  build({
    entryPoints: ['desktop/main.ts'],
    outfile: join(out, 'main.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    external: ['electron'],
    minify: true,
  }),
  build({
    entryPoints: ['desktop/appearance-preload.ts'],
    outfile: join(out, 'appearance-preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    external: ['electron'],
    minify: true,
  }),
  (async () => {
    await cp('desktop/migrations', migrations, { recursive: true })
    await copyFile('server/migrations/0001_catalog.sql', join(migrations, '0001_catalog.sql'))
    await writeFile(join(out, 'package.json'), JSON.stringify({
      name: pkg.name, productName: 'Культура', version: pkg.version, type: 'module', main: 'main.js',
    }))
  })(),
])
