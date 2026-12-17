/**
 * Regenerates every app icon and splash screen from the vector sources
 * in resources/ (icon.svg + logo-mark.svg).
 *
 *   node resources/generate-icons.mjs
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const root = path.resolve(import.meta.dirname, '..')
const res = path.join(root, 'android/app/src/main/res')
const iconSvg = path.join(root, 'resources/icon.svg')
const markSvg = path.join(root, 'resources/logo-mark.svg')
const iconPng = path.join(root, 'resources/icon.png')

const BG = '#160C22'

const webSizes = [48, 72, 96, 128, 192, 256, 512]

// Android density buckets -------------------------------------------------
const densities = {
  ldpi: 0.75,
  mdpi: 1,
  hdpi: 1.5,
  xhdpi: 2,
  xxhdpi: 3,
  xxxhdpi: 4,
}

// Splash sizes per density bucket (portrait / landscape) -------------------
const splashSizes = {
  ldpi: { port: [240, 320], land: [320, 240] },
  mdpi: { port: [320, 480], land: [480, 320] },
  hdpi: { port: [480, 800], land: [800, 480] },
  xhdpi: { port: [720, 1280], land: [1280, 720] },
  xxhdpi: { port: [960, 1600], land: [1600, 960] },
  xxxhdpi: { port: [1280, 1920], land: [1920, 1280] },
}

const circleMask = (size) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`,
  )

const backgroundSvg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <defs>
    <linearGradient id="bg" x1="0.12" y1="0.08" x2="0.92" y2="0.96">
      <stop offset="0" stop-color="#331A4E"/>
      <stop offset="0.5" stop-color="#1F1130"/>
      <stop offset="1" stop-color="#120A1D"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.47" r="0.52">
      <stop offset="0" stop-color="#B57BFF" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#B57BFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#bg)"/>
  <circle cx="${size / 2}" cy="${size * 0.47}" r="${size * 0.49}" fill="url(#glow)"/>
</svg>`

const splashSvg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#B57BFF" stop-opacity="0.28"/>
      <stop offset="0.5" stop-color="#8B5CF6" stop-opacity="0.08"/>
      <stop offset="1" stop-color="#8B5CF6" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="${BG}"/>
  <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) * 0.42}" fill="url(#glow)"/>
</svg>`

const out = (p) => path.join(root, p)
const ensure = (dir) => mkdir(dir, { recursive: true })

async function render(svg, size) {
  return sharp(path.isAbsolute(svg) ? svg : out(svg))
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
}

// -------------------------------------------------------------------------
// 1. Master PNGs
// -------------------------------------------------------------------------
await sharp(iconSvg).resize(1024, 1024).png({ compressionLevel: 9 }).toFile(iconPng)
await sharp(markSvg).resize(1024, 1024).png({ compressionLevel: 9 }).toFile(out('resources/logo-mark.png'))
console.log('resources/icon.png, resources/logo-mark.png')

// -------------------------------------------------------------------------
// 2. Web / PWA icons (public/icons + root icons)
// -------------------------------------------------------------------------
await ensure(out('public/icons'))
await ensure(out('icons'))
for (const size of webSizes) {
  const png = await render(iconSvg, size)
  await sharp(png).png({ compressionLevel: 9 }).toFile(out(`public/icons/icon-${size}.png`))
  await sharp(png).png({ compressionLevel: 9 }).toFile(out(`icons/icon-${size}.png`))
  await sharp(png).webp({ quality: 92 }).toFile(out(`icons/icon-${size}.webp`))
}
// Apple touch icon
await sharp(await render(iconSvg, 180)).png().toFile(out('public/apple-touch-icon.png'))
// Keep SVG copies next to the raster set for crisp in-app use
await writeFile(out('icons/icon.svg'), await readFile(iconSvg))
await ensure(out('public/icons'))
await writeFile(out('public/icons/icon.svg'), await readFile(iconSvg))
await writeFile(out('public/icons/logo-mark.svg'), await readFile(markSvg))
await writeFile(out('icons/logo-mark.svg'), await readFile(markSvg))
console.log(`web icons: ${webSizes.length} sizes`)

// -------------------------------------------------------------------------
// 3. Favicon (rounded web icon)
// -------------------------------------------------------------------------
const faviconArt = await sharp(iconSvg).resize(256, 256).png().toBuffer()
await sharp(faviconArt)
  .composite([
    {
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" rx="58" fill="#fff"/></svg>`,
      ),
      blend: 'dest-in',
    },
  ])
  .png()
  .toFile(out('public/favicon.png'))
await writeFile(
  out('icons/favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs><clipPath id="s"><rect width="1024" height="1024" rx="224"/></clipPath></defs>
  <image href="icon.svg" width="1024" height="1024" clip-path="url(#s)"/>
</svg>
`,
)
console.log('favicon')

// -------------------------------------------------------------------------
// 4. Android launcher icons
// -------------------------------------------------------------------------
for (const [density, scale] of Object.entries(densities)) {
  const dir = out(`android/app/src/main/res/mipmap-${density}`)
  await ensure(dir)

  const legacy = Math.round(48 * scale)
  const adaptive = Math.round(108 * scale)

  const legacyPng = await render(iconSvg, legacy)
  await sharp(legacyPng).png().toFile(path.join(dir, 'ic_launcher.png'))
  await sharp(legacyPng)
    .composite([{ input: circleMask(legacy), blend: 'dest-in' }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_round.png'))

  // adaptive background layer (full bleed)
  await sharp(Buffer.from(backgroundSvg(adaptive))).png().toFile(path.join(dir, 'ic_launcher_background.png'))

  // adaptive foreground layer: mark kept inside the 66% safe zone
  const markSize = Math.round(adaptive * 0.88)
  const mark = await sharp(markSvg).resize(markSize, markSize).png().toBuffer()
  await sharp({
    create: { width: adaptive, height: adaptive, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: mark, left: Math.round((adaptive - markSize) / 2), top: Math.round((adaptive - markSize) / 2) }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_foreground.png'))
}
console.log('android launcher icons')

// -------------------------------------------------------------------------
// 5. Android splash screens
// -------------------------------------------------------------------------
for (const [density, { port, land }] of Object.entries(splashSizes)) {
  for (const [orientation, [w, h]] of [
    ['port', port],
    ['land', land],
  ]) {
    const markSize = Math.round(Math.min(w, h) * 0.36)
    const mark = await sharp(markSvg).resize(markSize, markSize).png().toBuffer()
    for (const suffix of ['', '-night']) {
      // Android qualifier order is orientation -> night -> density
      const dirName =
        suffix === '-night'
          ? `drawable-${orientation}-night-${density}`
          : `drawable-${orientation}-${density}`
      const dir = out(`android/app/src/main/res/${dirName}`)
      await ensure(dir)
      await sharp(Buffer.from(splashSvg(w, h)))
        .composite([{ input: mark, left: Math.round((w - markSize) / 2), top: Math.round((h - markSize) / 2) }])
        .png({ compressionLevel: 9 })
        .toFile(path.join(dir, 'splash.png'))
    }
  }
}
// generic fallback drawable
{
  const w = 320
  const h = 480
  const markSize = Math.round(Math.min(w, h) * 0.36)
  const mark = await sharp(markSvg).resize(markSize, markSize).png().toBuffer()
  for (const dir of ['drawable', 'drawable-night']) {
    await ensure(out(`android/app/src/main/res/${dir}`))
    await sharp(Buffer.from(splashSvg(w, h)))
      .composite([{ input: mark, left: Math.round((w - markSize) / 2), top: Math.round((h - markSize) / 2) }])
      .png({ compressionLevel: 9 })
      .toFile(out(`android/app/src/main/res/${dir}/splash.png`))
  }
}
console.log('android splash screens')

// -------------------------------------------------------------------------
// 6. Capacitor splash source (2732 x 2732)
// -------------------------------------------------------------------------
{
  const size = 2732
  const markSize = Math.round(size * 0.34)
  const mark = await sharp(markSvg).resize(markSize, markSize).png().toBuffer()
  await sharp(Buffer.from(splashSvg(size, size)))
    .composite([{ input: mark, left: Math.round((size - markSize) / 2), top: Math.round((size - markSize) / 2) }])
    .png({ compressionLevel: 9 })
    .toFile(out('resources/splash.png'))
}
console.log('resources/splash.png')
console.log('done')
