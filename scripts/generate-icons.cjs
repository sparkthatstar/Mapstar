/**
 * Generate mobile / PWA icon PNGs from the gold brand SVG.
 *
 * Android only installs a real icon when the manifest offers PNG bitmaps, and
 * iOS ignores SVG apple-touch-icons entirely, so the SVG master is rasterised
 * here into every size the launchers ask for.
 *
 *   node scripts/generate-icons.cjs
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const root = path.join(__dirname, '..')
const master = fs.readFileSync(path.join(root, 'src', 'app', 'icon.svg'), 'utf8')

// Maskable / Apple icons must be full-bleed squares: the launcher applies its
// own rounding mask, and transparent corners would render as black on iOS.
const square = master
  .replace(/rx="15"/g, 'rx="0"')
  .replace(/rx="14\.25"/g, 'rx="0"')
  .replace(/rx="12\.4"/g, 'rx="0"')

const jobs = [
  { svg: master, size: 192, file: 'icon-192.png' },
  { svg: master, size: 512, file: 'icon-512.png' },
  { svg: square, size: 512, file: 'icon-maskable-512.png' },
  { svg: square, size: 180, file: 'apple-touch-icon.png' },
]

;(async () => {
  for (const job of jobs) {
    await sharp(Buffer.from(job.svg), { density: 384 })
      .resize(job.size, job.size)
      .png({ compressionLevel: 9 })
      .toFile(path.join(root, 'public', job.file))
    console.log(`public/${job.file} (${job.size}x${job.size})`)
  }
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
