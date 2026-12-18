import { execFile } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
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
const output = process.env.KULTURA_PACKAGE_OUTPUT || 'release'
const preview = process.env.KULTURA_PACKAGE_PREVIEW === '1'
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
    out: output,
    name: 'Культура',
    appBundleId: preview ? 'local.kultura.diary.bludo-preview' : 'local.kultura.diary',
    platform: 'darwin',
    arch: process.arch,
    electronVersion: pkg.devDependencies.electron,
    icon,
    asar: true,
    ignore: /^\/(?!(?:renderer|migrations)(?:\/|$)|(?:package\.json|main\.js|appearance-preload\.cjs)$).+/,
    extendInfo: {
      ...(preview ? { CFBundleDisplayName: 'Культура (демо)' } : {}),
      NSPhotoLibraryUsageDescription: 'Культура открывает медиатеку, чтобы добавить выбранные фотографии в «Блюдо» или «Позу».',
    },
    overwrite: true,
  })
  const bundle = join(target, 'Культура.app')
  if (preview) await writeFile(join(bundle, 'Contents', 'Resources', 'kultura-preview'), '')
  const frameworks = join(bundle, 'Contents', 'Frameworks')
  const native = join(frameworks, 'bludo.node')
  await copyFile('dist-desktop/bludo.node', native)
  for (const entry of await readdir(frameworks)) {
    await run('/usr/bin/codesign', ['--force', '--sign', '-', join(frameworks, entry)])
  }
  const entitlements = join(work, 'entitlements.plist')
  await writeFile(entitlements, '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<plist version="1.0"><dict><key>com.apple.security.personal-information.photos-library</key><true/></dict></plist>\n')
  await run('/usr/bin/codesign', ['--force', '--entitlements', entitlements, '--sign', '-', bundle])
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle])
  console.log(bundle)
} finally {
  await rm(work, { recursive: true, force: true })
}
