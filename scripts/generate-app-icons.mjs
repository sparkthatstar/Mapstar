// Regenerates every app icon from public/icon.svg (the single source of truth):
//   PWA:      public/icon-192.png, icon-512.png, icon-maskable-512.png,
//             public/apple-touch-icon.png
//   Android:  mipmap ic_launcher / ic_launcher_round (legacy) and
//             ic_launcher_foreground (adaptive, mark only — the gradient
//             background lives in res/drawable/ic_launcher_background.xml)
// Run: node scripts/generate-app-icons.mjs
import sharp from 'sharp'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iconSvg = readFileSync(join(root, 'public/icon.svg'), 'utf8')

// Mark-only variant: strip the squircle tile (background rects + rims) so the
// white star + navy pin can sit on Android's adaptive background. The mark
// occupies the centre of the 64x64 viewBox, i.e. inside the adaptive safe zone.
const markSvg = iconSvg
  .replace(/<rect width="64" height="64"[^>]*\/>/g, '')
  .replace(/<rect x="0\.75"[^>]*\/>/g, '')
  .replace(/<rect x="2\.6"[^>]*\/>/g, '')

// Full-bleed gold gradient square (for maskable / Apple icons). Stops
// mirror public/icon.svg's tile gradient.
const gradientSvg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="#FFF9E4"/><stop offset="30%" stop-color="#F8E49B"/>
    <stop offset="62%" stop-color="#E9C55F"/><stop offset="100%" stop-color="#C9A227"/>
  </linearGradient></defs>
  <rect width="100" height="100" fill="url(#g)"/></svg>`

async function renderSquircle(size) {
  return sharp(Buffer.from(iconSvg)).resize(size, size).png().toBuffer()
}
async function renderCenteredOnGradient(canvas, inner) {
  const bg = await sharp(Buffer.from(gradientSvg(canvas))).png().toBuffer()
  const fg = await renderSquircle(inner)
  const off = Math.round((canvas - inner) / 2)
  return sharp(bg).composite([{ input: fg, left: off, top: off }]).png().toBuffer()
}
async function renderMark(size) {
  return sharp(Buffer.from(markSvg)).resize(size, size).png().toBuffer()
}

const jobs = []
const add = (relPath, promise) => jobs.push({ relPath, promise })

// PWA icons
add('public/icon-512.png', renderSquircle(512))
add('public/icon-192.png', renderSquircle(192))
add('public/icon-maskable-512.png', renderCenteredOnGradient(512, 410))
add('public/apple-touch-icon.png', renderCenteredOnGradient(180, 162))

// Android: legacy launcher + round, and adaptive foregrounds
const densities = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
]
for (const [density, legacy, foreground] of densities) {
  const dir = `android/app/src/main/res/mipmap-${density}`
  add(`${dir}/ic_launcher.png`, renderSquircle(legacy))
  add(`${dir}/ic_launcher_round.png`, renderSquircle(legacy))
  add(`${dir}/ic_launcher_foreground.png`, renderMark(foreground))
}

// Android splash screens: deep-navy gradient with the app icon centred.
// (The previous splash was one-off wordmark artwork with no source file in
// the repo, so it cannot be faithfully re-rendered — icon-only splash keeps
// the branding correct after logo changes.)
async function renderSplash(w, h) {
  const bg = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="none">
    <defs><linearGradient id="n" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1B3A75"/><stop offset="100%" stop-color="#0A1836"/>
    </linearGradient></defs><rect width="100" height="100" fill="url(#n)"/></svg>`))
    .resize(w, h)
    .png()
    .toBuffer()
  const iconSize = Math.round(Math.min(w, h) * 0.38)
  const fg = await renderSquircle(iconSize)
  return sharp(bg)
    .composite([{ input: fg, left: Math.round((w - iconSize) / 2), top: Math.round((h - iconSize) / 2) }])
    .png()
    .toBuffer()
}
const resDir = join(root, 'android/app/src/main/res')
if (existsSync(resDir)) {
  for (const entry of readdirSync(resDir)) {
    if (!/^drawable-(port|land)-/.test(entry)) continue
    const splashPath = join(resDir, entry, 'splash.png')
    if (!existsSync(splashPath)) continue
    const meta = await sharp(splashPath).metadata()
    if (meta.width && meta.height) {
      add(`android/app/src/main/res/${entry}/splash.png`, renderSplash(meta.width, meta.height))
    }
  }
}

for (const { relPath, promise } of jobs) {
  const buf = await promise
  const out = join(root, relPath)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, buf)
  const meta = await sharp(buf).metadata()
  console.log(`${relPath}  ${meta.width}x${meta.height}`)
}
console.log('Done —', jobs.length, 'icons generated from public/icon.svg')
