// Regenerates every app icon from public/logo-source.png (the master artwork,
// white background removed automatically):
//   PWA:      public/icon-192.png, icon-512.png, icon-maskable-512.png,
//             public/apple-touch-icon.png
//   Android:  mipmap ic_launcher / ic_launcher_round (legacy),
//             ic_launcher_foreground (adaptive — squircle on transparent,
//             gradient background lives in res/drawable/ic_launcher_background.xml),
//             drawable-*/splash.png (navy gradient + centred icon)
// Run: node scripts/generate-app-icons.mjs
// To change the logo: drop a new square artwork over public/logo-source.png
// (white surrounds are auto-removed) and re-run this script.
import sharp from 'sharp'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = join(root, 'public/logo-source.png')

// --- Remove the white surround: flood-fill from the borders through
// near-white/transparent pixels only, so white highlights *inside* the
// artwork (e.g. the compass needle) are preserved. Then trim to the bbox.
async function loadTrimmedMaster() {
  const { data, info } = await sharp(sourcePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  const px = (x, y) => (y * w + x) * 4
  const isBg = (x, y) => {
    const i = px(x, y)
    return data[i + 3] < 10 || Math.min(data[i], data[i + 1], data[i + 2]) > 235
  }
  const exterior = new Uint8Array(w * h)
  const stack = []
  for (let x = 0; x < w; x++) stack.push([x, 0], [x, h - 1])
  for (let y = 0; y < h; y++) stack.push([0, y], [w - 1, y])
  while (stack.length) {
    const [x, y] = stack.pop()
    const idx = y * w + x
    if (exterior[idx] || !isBg(x, y)) continue
    exterior[idx] = 1
    if (x > 0) stack.push([x - 1, y])
    if (x < w - 1) stack.push([x + 1, y])
    if (y > 0) stack.push([x, y - 1])
    if (y < h - 1) stack.push([x, y + 1])
  }
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      const i = px(x, y)
      if (exterior[idx]) {
        data[i + 3] = 0
        continue
      }
      // Feather bright edge pixels next to the removed surround.
      const nearExterior =
        (x > 0 && exterior[idx - 1]) || (x < w - 1 && exterior[idx + 1]) ||
        (y > 0 && exterior[idx - w]) || (y < h - 1 && exterior[idx + w])
      if (nearExterior) {
        const m = Math.min(data[i], data[i + 1], data[i + 2])
        if (m > 200) data[i + 3] = Math.max(0, Math.min(data[i + 3], (255 - m) * 3))
      }
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    .png()
    .toBuffer()
  // Persist the cleaned master so future runs start from transparent artwork.
  writeFileSync(sourcePath, trimmed)
  console.log(`logo-source.png trimmed to ${maxX - minX + 1}x${maxY - minY + 1} (white surround removed)`)
  return trimmed
}

const trimmedMaster = await loadTrimmedMaster()

// Polished metallic gold border following the tile's rounded corners
// (measured corner radius ≈ 31.7% of width). Layered strokes — bronze
// shadow base, gold body, champagne highlight, inner separation line —
// give the refined bevelled 3D edge. Applied at master resolution so the
// thickness stays proportional at every output size. The saved master
// (logo-source.png) stays borderless; derivatives get the border.
async function addGoldBorder(trimmed) {
  const meta = await sharp(trimmed).metadata()
  const w = meta.width, h = meta.height
  const r = Math.round(w * 0.317)
  const rect = (inset, stroke, sw, opacity = 1) =>
    `<rect x="${inset}" y="${inset}" width="${w - inset * 2}" height="${h - inset * 2}" rx="${Math.max(0, r - inset)}" fill="none" stroke="${stroke}" stroke-width="${sw}" opacity="${opacity}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFF3C4"/><stop offset="25%" stop-color="#F1D27B"/>
      <stop offset="48%" stop-color="#C9A227"/><stop offset="66%" stop-color="#F6E27A"/>
      <stop offset="85%" stop-color="#A97E1C"/><stop offset="100%" stop-color="#E9CE7A"/>
    </linearGradient>
    <linearGradient id="goldHi" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFEF5"/><stop offset="50%" stop-color="#FBE9A7"/><stop offset="100%" stop-color="#EAD27C"/>
    </linearGradient>
  </defs>
  ${rect(6, '#6E5518', 10, 0.9)}
  ${rect(10, 'url(#gold)', 11)}
  ${rect(14.5, 'url(#goldHi)', 3.5, 0.95)}
  ${rect(18, 'rgba(58,38,4,0.5)', 2.5)}
</svg>`
  const overlay = await sharp(Buffer.from(svg)).png().toBuffer()
  return sharp(trimmed).composite([{ input: overlay, left: 0, top: 0 }]).png().toBuffer()
}

const master = await addGoldBorder(trimmedMaster)

// Navy gradient approximating the artwork's squircle field (maskable/Apple
// backdrops and splash screens blend into the icon's own navy).
const navySvg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="none">
  <defs><linearGradient id="n" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="#1D3A8F"/><stop offset="55%" stop-color="#0E2560"/><stop offset="100%" stop-color="#081840"/>
  </linearGradient></defs><rect width="100" height="100" fill="url(#n)"/></svg>`

async function renderSquircle(size) {
  return sharp(master).resize(size, size).png().toBuffer()
}
async function renderCenteredOnNavy(canvas, inner) {
  const bg = await sharp(Buffer.from(navySvg(canvas, canvas))).png().toBuffer()
  const fg = await renderSquircle(inner)
  const off = Math.round((canvas - inner) / 2)
  return sharp(bg).composite([{ input: fg, left: off, top: off }]).png().toBuffer()
}
async function renderForeground(size) {
  const inner = Math.round(size * 0.78)
  const fg = await renderSquircle(inner)
  const off = Math.round((size - inner) / 2)
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: fg, left: off, top: off }])
    .png()
    .toBuffer()
}
async function renderSplash(w, h) {
  const bg = await sharp(Buffer.from(navySvg(w, h))).resize(w, h).png().toBuffer()
  const iconSize = Math.round(Math.min(w, h) * 0.38)
  const fg = await renderSquircle(iconSize)
  return sharp(bg)
    .composite([{ input: fg, left: Math.round((w - iconSize) / 2), top: Math.round((h - iconSize) / 2) }])
    .png()
    .toBuffer()
}

const jobs = []
const add = (relPath, promise) => jobs.push({ relPath, promise })

// PWA icons
add('public/icon-512.png', renderSquircle(512))
add('public/icon-192.png', renderSquircle(192))
add('public/icon-maskable-512.png', renderCenteredOnNavy(512, 460))
add('public/apple-touch-icon.png', renderCenteredOnNavy(180, 172))

// Android: legacy launcher + round, adaptive foregrounds, splashes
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
  add(`${dir}/ic_launcher_foreground.png`, renderForeground(foreground))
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
console.log('Done —', jobs.length, 'icons generated from public/logo-source.png')
