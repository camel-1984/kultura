import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { packager } from '@electron/packager'

if (process.platform !== 'darwin') throw new Error('Сборка .app выполняется на macOS.')
const run = promisify(execFile)
const work = await mkdtemp(join(tmpdir(), 'kultura-icon-'))
const iconset = join(work, 'Культура.iconset')
const icon = join(work, 'Культура.icns')
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
try {
  await mkdir(iconset)
  await Promise.all(
    [16, 32, 128, 256, 512].flatMap((size) =>
      [1, 2].map((scale) => {
        const pixels = String(size * scale)
        const file = join(iconset, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`)
        return run('/usr/bin/sips', ['-z', pixels, pixels, 'public/icon-512.png', '--out', file])
      }),
    ),
  )
  await run('/usr/bin/iconutil', ['-c', 'icns', iconset, '-o', icon])
  const [target] = await packager({
    dir: 'dist-desktop',
    out: 'release',
    name: 'Культура',
    appBundleId: 'local.kultura.diary',
    platform: 'darwin',
    arch: process.arch,
    electronVersion: pkg.devDependencies.electron,
    icon,
    asar: true,
    overwrite: true,
  })
  const bundle = join(target, 'Культура.app')
  await run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', bundle])
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle])
  console.log(bundle)
} finally {
  await rm(work, { recursive: true, force: true })
}
