#!/usr/bin/env node
/* Karma's app icons: the default one and the alternate home-screen icons (Settings → Look & Home →
 * App icon), drawn from src/lib/app-icon-variants.js and the K symbol in resources/karma-symbol.svg
 * (the brand file as supplied: four polygons in a 512 grid; only its geometry is read, the colours
 * come from the variants).
 *
 * The symbol is a handful of polygons, so this draws them itself (4x4 to 8x8 samples per pixel for
 * the edges) and writes the PNGs with node:zlib: no sharp or resvg to install, and the same bytes
 * on every machine, which the test checks. A variant with `art` (Halloween) is a hand-made SVG
 * instead, drawn by the small renderer below (rect, circle, line, polyline, polygon, one radial
 * gradient). Written per variant:
 *   resources/icon.svg                                        the default icon's source (the 1024 art
 *                                                             @capacitor/assets and the stores start from)
 *   resources/icons/<id>.svg                                  the source (the glyph ones only)
 *   public/app-icons/<id>.png                                 112 px preview for the settings row
 *   ios/App/App/Assets.xcassets/AppIcon-<Name>.appiconset/    1024 px, opaque (Apple refuses alpha)
 *   android/app/src/main/res/mipmap-<dpi>/ic_launcher_<id>{,_round,_foreground}.png
 *   android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_<id>{,_round}.xml
 *   android/app/src/main/res/values/app_icons.xml             the adaptive icons' background colours
 *   android/app/src/main/res/drawable/ic_launcher_monochrome.xml  the glyph alone, for Android 13's
 *                                                             themed icons (Material You, #311); every
 *                                                             adaptive icon names it, the default too
 * The default icon has its own files, drawn here from the same symbol and palette (the brand's
 * purple gradient, light-purple K):
 *   android/app/src/main/res/mipmap-<dpi>/ic_launcher{,_round,_foreground,_background}.png
 *                                                             legacy (rounded square), round, and the
 *                                                             adaptive icon's two layers
 *   android/app/src/sideloadDebug/res/...                     the sideload debug build's copy of them
 *   ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
 *   public/icon-180.png, public/icon-512.png                  the PWA's
 *
 * Usage: node scripts/app-icons.mjs            write everything
 *        node scripts/app-icons.mjs --check    exit 1 when a committed file differs from a fresh draw */
import { deflateSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_ICON_VARIANTS } from '../src/lib/app-icon-variants.js'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RES = 'android/app/src/main/res'

// Launcher icon in px per density (48 dp), and the adaptive layer (108 dp) beside it.
export const DENSITIES = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
export const PREVIEW = 112
export const IOS_SIZE = 1024

/** The K symbol's polygons, [[x, y], ...] each, in its own 512 grid: read from the brand's SVG. */
export function glyph(svg = readFileSync(join(ROOT, 'resources/karma-symbol.svg'), 'utf8')) {
  return [...svg.matchAll(/<polygon\s+points="([^"]+)"/g)]
    .map(m => m[1].trim().split(/\s+/).map(p => p.split(',').map(Number)))
}

// Where the symbol sits in an icon (the brand's own app icon): its 512 grid shrunk to 21/32 and
// centred, so the K covers 59% of the width and clears every launcher mask's safe zone.
export const PLACE = { scale: 21 / 32, offset: 88 }
// The corner radius of the legacy square launcher icon, as a share of its side (the brand's app icon).
export const CORNER = 7 / 32
export const placed = (polys = glyph()) =>
  polys.map(p => p.map(([x, y]) => [PLACE.offset + PLACE.scale * x, PLACE.offset + PLACE.scale * y]))

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

/** One icon `size` px square: the background (a diagonal gradient when the variant has `bg2`), the
 *  symbol on it, and optionally a cut: `round` a circle (alpha at the edge), `radius` a rounded
 *  square (the share of the side). `layer` draws one of the adaptive icon's two layers instead:
 *  'bg' the background alone, 'fg' the symbol alone on transparent. */
export function draw(v, size, { round = false, radius = 0, layer = null, shape = placed() } = {}) {
  if (v.art) return drawArt(readFileSync(join(ROOT, v.art), 'utf8'), size, { round })
  const k = size <= 256 ? 8 : 4
  const bg = rgb(v.bg), bg2 = v.bg2 ? rgb(v.bg2) : bg, fg = rgb(v.fg)
  const alpha = round || radius > 0 || layer === 'fg'
  const ch = alpha ? 4 : 3
  const out = Buffer.alloc(size * size * ch)
  const scale = 512 / size
  const r = radius * size
  // Per sample row, the symbol's spans across it: the inner loop then only compares numbers.
  const spans = []
  for (let s = 0; s < size * k; s++) {
    const gy = (s + 0.5) / k * scale
    const xs = []
    for (const p of shape) {
      const cut = []
      for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
        const [xa, ya] = p[a], [xb, yb] = p[b]
        if ((ya > gy) !== (yb > gy)) cut.push(xa + (gy - ya) * (xb - xa) / (yb - ya))
      }
      cut.sort((m, n) => m - n)
      for (let c = 0; c + 1 < cut.length; c += 2) xs.push([cut[c], cut[c + 1]])
    }
    spans.push(xs)
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let inside = 0, on = 0
    for (let sy = 0; sy < k; sy++) {
      const py = y + (sy + 0.5) / k
      const row = spans[y * k + sy]
      for (let sx = 0; sx < k; sx++) {
        const px = x + (sx + 0.5) / k
        if (round) {
          const dx = px - size / 2, dy = py - size / 2
          if (dx * dx + dy * dy > (size / 2) * (size / 2)) continue
        } else if (r > 0) {
          const cx = px < r ? r : px > size - r ? size - r : px
          const cy = py < r ? r : py > size - r ? size - r : py
          if ((px - cx) ** 2 + (py - cy) ** 2 > r * r) continue
        }
        inside++
        const gx = px * scale
        for (const [a, b] of row) if (gx >= a && gx < b) { on++; break }
      }
    }
    const o = (y * size + x) * ch
    const t = (x + 0.5 + y + 0.5) / (2 * size)
    if (layer === 'fg') {
      for (let c = 0; c < 3; c++) out[o + c] = fg[c]
      out[o + 3] = Math.round(255 * on / (k * k))
      continue
    }
    const a = layer === 'bg' || !inside ? 0 : on / inside
    for (let c = 0; c < 3; c++) {
      const base = bg[c] + (bg2[c] - bg[c]) * t
      out[o + c] = Math.round(base + (fg[c] - base) * a)
    }
    if (alpha) out[o + 3] = Math.round(255 * inside / (k * k))
  }
  return png(size, size, out, ch)
}

// --- the hand-made icons: a renderer for the little SVG they are allowed to use ---
// Painted back to front like SVG: each sample takes the colour of the topmost shape covering it.
// Strokes are capsules (round caps and joins), polygons fill even-odd, and a fill may be the one
// userSpaceOnUse radialGradient with two stops. Coordinates in the 512 viewBox.

const num = (a, k, d = 0) => (a[k] === undefined ? d : Number(a[k]))
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]))
const pts = s => s.trim().split(/[\s,]+/).map(Number).reduce((o, n, i) => (i % 2 ? o[o.length - 1].push(n) : o.push([n]), o), [])

/** The SVG as a list of shapes, each { hit(x, y), color(x, y), box }: what drawArt paints. */
export function scene(svg) {
  const grads = {}
  for (const m of svg.matchAll(/<radialGradient\b([^>]*)>([\s\S]*?)<\/radialGradient>/g)) {
    const a = attrs(m[1])
    const stops = [...m[2].matchAll(/<stop\b([^>]*)\/>/g)].map(s => attrs(s[1]))
    grads[a.id] = { cx: num(a, 'cx'), cy: num(a, 'cy'), r: num(a, 'r'), c0: rgb(stops[0]['stop-color']), c1: rgb(stops[stops.length - 1]['stop-color']) }
  }
  const paint = f => {
    const g = /^url\(#(.+)\)$/.exec(f)
    if (!g) { const c = rgb(f); return () => c }
    const { cx, cy, r, c0, c1 } = grads[g[1]]
    return (x, y) => {
      const t = Math.min(1, Math.hypot(x - cx, y - cy) / r)
      return [0, 1, 2].map(i => c0[i] + (c1[i] - c0[i]) * t)
    }
  }
  const body = svg.replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  const stack = [{}]
  const shapes = []
  for (const m of body.matchAll(/<(\/?)(\w+)\b([^>]*?)(\/?)>/g)) {
    const [, close, name, raw, self] = m
    if (name === 'svg') continue
    if (name === 'g') { close ? stack.pop() : stack.push({ ...stack[stack.length - 1], ...attrs(raw) }); continue }
    if (close) continue
    const a = { ...stack[stack.length - 1], ...attrs(raw) }
    if (!self) throw new Error(`app icon art: <${name}> must close itself`)
    if (name === 'rect') {
      const x = num(a, 'x'), y = num(a, 'y'), w = num(a, 'width'), h = num(a, 'height')
      shapes.push({ box: [x, y, x + w, y + h], hit: (px, py) => px >= x && px < x + w && py >= y && py < y + h, color: paint(a.fill) })
    } else if (name === 'circle') {
      const cx = num(a, 'cx'), cy = num(a, 'cy'), r = num(a, 'r')
      shapes.push({ box: [cx - r, cy - r, cx + r, cy + r], hit: (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r, color: paint(a.fill) })
    } else if (name === 'line' || name === 'polyline') {
      const p = name === 'line' ? [[num(a, 'x1'), num(a, 'y1')], [num(a, 'x2'), num(a, 'y2')]] : pts(a.points)
      const hw = num(a, 'stroke-width', 1) / 2
      const segs = p.slice(1).map((q, i) => [p[i], q])
      const xs = p.map(q => q[0]), ys = p.map(q => q[1])
      shapes.push({
        box: [Math.min(...xs) - hw, Math.min(...ys) - hw, Math.max(...xs) + hw, Math.max(...ys) + hw],
        hit: (px, py) => segs.some(([[x1, y1], [x2, y2]]) => {
          const dx = x2 - x1, dy = y2 - y1
          const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)))
          return (px - x1 - t * dx) ** 2 + (py - y1 - t * dy) ** 2 <= hw * hw
        }),
        color: paint(a.stroke),
      })
    } else if (name === 'polygon') {
      const p = pts(a.points)
      const xs = p.map(q => q[0]), ys = p.map(q => q[1])
      shapes.push({
        box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        hit: (px, py) => {
          let inside = false
          for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
            const [xi, yi] = p[i], [xj, yj] = p[j]
            if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside
          }
          return inside
        },
        color: paint(a.fill),
      })
    } else throw new Error(`app icon art: no <${name}> in the renderer`)
  }
  return shapes.reverse()   // topmost first
}

/** A hand-made icon `size` px square, 4x4 samples per pixel: opaque (iOS, Android square and
 *  adaptive layer), or cut to a circle with alpha at the edge (Android round). */
export function drawArt(svg, size, { round = false } = {}) {
  const shapes = scene(svg)
  const k = 4, scale = 512 / size
  const ch = round ? 4 : 3
  const out = Buffer.alloc(size * size * ch)
  for (let y = 0; y < size; y++) {
    // Only the shapes this pixel row can touch.
    const y0 = y * scale, y1 = (y + 1) * scale
    const row = shapes.filter(s => s.box[1] <= y1 && s.box[3] >= y0)
    for (let x = 0; x < size; x++) {
      const x0 = x * scale, x1 = (x + 1) * scale
      const here = row.filter(s => s.box[0] <= x1 && s.box[2] >= x0)
      const sum = [0, 0, 0]
      let inside = 0
      for (let sy = 0; sy < k; sy++) for (let sx = 0; sx < k; sx++) {
        if (round) {
          const dx = x + (sx + 0.5) / k - size / 2, dy = y + (sy + 0.5) / k - size / 2
          if (dx * dx + dy * dy > (size / 2) * (size / 2)) continue
        }
        inside++
        const px = (x + (sx + 0.5) / k) * scale, py = (y + (sy + 0.5) / k) * scale
        const s = here.find(sh => sh.hit(px, py))
        const c = s ? s.color(px, py) : [0, 0, 0]
        sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]
      }
      const o = (y * size + x) * ch
      for (let c = 0; c < 3; c++) out[o + c] = inside ? Math.round(sum[c] / inside) : 0
      if (round) out[o + 3] = Math.round(255 * inside / (k * k))
    }
  }
  return png(size, size, out, ch)
}

// --- PNG, the bare minimum: IHDR, one IDAT, IEND; filter 0 on every row ---
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(w, h, pixels, ch) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = ch === 4 ? 6 : 2   // 8 bit, RGBA or RGB
  const raw = Buffer.alloc(h * (w * ch + 1))
  for (let y = 0; y < h; y++) pixels.copy(raw, y * (w * ch + 1) + 1, y * w * ch, (y + 1) * w * ch)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** Width, height and whether the PNG has an alpha channel, read from its header. */
export function pngInfo(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: buf[25] === 6 || buf[25] === 4 }
}

const fmt = n => String(Math.round(n * 100) / 100)
const svgOf = (v, shape) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <!-- Karma app icon "${v.id}", written by scripts/app-icons.mjs (the K of resources/karma-symbol.svg). -->${v.bg2 ? `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${v.bg}"/>
      <stop offset="1" stop-color="${v.bg2}"/>
    </linearGradient>
  </defs>` : ''}
  <rect width="512" height="512" fill="${v.bg2 ? 'url(#bg)' : v.bg}"/>
  <g fill="${v.fg}">
${shape.map(p => `    <polygon points="${p.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(' ')}"/>`).join('\n')}
  </g>
</svg>
`

// The same layers the other adaptive icons use: the whole square icon
// as the foreground, inset to the 72 dp the launcher's mask shows, so every variant sits exactly
// where the original does. The colour behind it only shows where a launcher moves the layers.
const adaptive = id => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_${id}_background" />
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_${id}_foreground" android:inset="16.7%" />
    </foreground>
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`

// Android 13 and up tint this with the wallpaper's colours when themed icons are on (#311): only
// its shape counts. The K's polygons, placed in the 108 dp layer the way the foregrounds are (inset
// 16.7%: the 512 grid across the middle 72 dp, so a 768 unit viewport with 128 units of margin), so
// the themed icon is the same size as the coloured one.
export const monochrome = shape => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs: the K of resources/karma-symbol.svg, for themed icons. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="768"
    android:viewportHeight="768">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="${shape.map(p => 'M' + p.map(([x, y]) => `${fmt(128 + x)},${fmt(128 + y)}`).join('L') + 'z').join('')}" />
</vector>
`

// The default icon's adaptive icon: a gradient layer and a symbol layer, each inset to the 72 dp the
// launcher's mask shows. The sideload debug build carries the same file (see files()).
const adaptiveDefault = `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs: Karma's icon as two layers (gradient, symbol). -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background>
        <inset android:drawable="@mipmap/ic_launcher_background" android:inset="16.7%" />
    </background>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.7%" />
    </foreground>
    <!-- Android 13 themed icons (#311): the symbol alone. -->
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`

const iosContents = `{
  "images" : [
    {
      "filename" : "icon-1024.png",
      "idiom" : "universal",
      "platform" : "ios",
      "size" : "1024x1024"
    }
  ],
  "info" : {
    "author" : "xcode",
    "version" : 1
  }
}
`

/** Every file this script owns, as [path relative to frontend/, () => contents]: drawn on demand. */
export function files(shape = placed()) {
  const out = []
  const colors = []
  const SIDE = 'android/app/src/sideloadDebug/res'
  for (const v of APP_ICON_VARIANTS) {
    out.push([`public/app-icons/${v.id}.png`, () => draw(v, PREVIEW, { shape })])
    if (v.id === 'default') {
      // The web install icons, the stores' 1024 and the Android launcher files all come from the
      // same symbol and palette; resources/icon.svg is the same art as a source for @capacitor/assets.
      out.push(['resources/icon.svg', () => svgOf(v, shape)])
      out.push(['public/icon-180.png', () => draw(v, 180, { shape })])
      out.push(['public/icon-512.png', () => draw(v, 512, { shape })])
      out.push(['ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', () => draw(v, IOS_SIZE, { shape })])
      for (const [dpi, f] of Object.entries(DENSITIES)) {
        const px = Math.round(48 * f), layer = Math.round(108 * f)
        const legacy = () => draw(v, px, { shape, radius: CORNER })
        const round = () => draw(v, px, { shape, round: true })
        out.push([`${RES}/mipmap-${dpi}/ic_launcher.png`, legacy])
        out.push([`${RES}/mipmap-${dpi}/ic_launcher_round.png`, round])
        out.push([`${RES}/mipmap-${dpi}/ic_launcher_foreground.png`, () => draw(v, layer, { shape, layer: 'fg' })])
        out.push([`${RES}/mipmap-${dpi}/ic_launcher_background.png`, () => draw(v, layer, { shape, layer: 'bg' })])
        // The sideload debug build names its icon in its own overlay; it is the same icon.
        out.push([`${SIDE}/mipmap-${dpi}/ic_launcher.png`, legacy])
        out.push([`${SIDE}/mipmap-${dpi}/ic_launcher_round.png`, round])
      }
      out.push([`${RES}/mipmap-anydpi-v26/ic_launcher.xml`, () => adaptiveDefault])
      out.push([`${RES}/mipmap-anydpi-v26/ic_launcher_round.xml`, () => adaptiveDefault])
      out.push([`${SIDE}/mipmap-anydpi-v26/ic_launcher.xml`, () => adaptiveDefault])
      out.push([`${SIDE}/mipmap-anydpi-v26/ic_launcher_round.xml`, () => adaptiveDefault])
      continue
    }
    if (!v.art) out.push([`resources/icons/${v.id}.svg`, () => svgOf(v, shape)])
    const set = `ios/App/App/Assets.xcassets/${v.ios}.appiconset`
    out.push([`${set}/Contents.json`, () => iosContents])
    out.push([`${set}/icon-1024.png`, () => draw(v, IOS_SIZE, { shape })])
    for (const [dpi, f] of Object.entries(DENSITIES)) {
      out.push([`${RES}/mipmap-${dpi}/ic_launcher_${v.id}.png`, () => draw(v, Math.round(48 * f), { shape })])
      out.push([`${RES}/mipmap-${dpi}/ic_launcher_${v.id}_round.png`, () => draw(v, Math.round(48 * f), { shape, round: true })])
      out.push([`${RES}/mipmap-${dpi}/ic_launcher_${v.id}_foreground.png`, () => draw(v, Math.round(108 * f), { shape })])
    }
    out.push([`${RES}/mipmap-anydpi-v26/ic_launcher_${v.id}.xml`, () => adaptive(v.id)])
    out.push([`${RES}/mipmap-anydpi-v26/ic_launcher_${v.id}_round.xml`, () => adaptive(v.id)])
    colors.push(`    <color name="ic_launcher_${v.id}_background">${v.bg}</color>`)
  }
  out.push([`${RES}/drawable/ic_launcher_monochrome.xml`, () => monochrome(shape)])
  out.push([`${RES}/values/app_icons.xml`, () => `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/app-icons.mjs: behind each alternate launcher icon. -->
<resources>
${colors.join('\n')}
</resources>
`])
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check')
  const bad = []
  for (const [rel, make] of files()) {
    const p = join(ROOT, rel)
    const body = make()
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body)
    if (check) {
      if (!existsSync(p) || !readFileSync(p).equals(buf)) bad.push(rel)
      continue
    }
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, buf)
  }
  if (bad.length) { console.error('app icons out of date (run node scripts/app-icons.mjs):\n  ' + bad.join('\n  ')); process.exit(1) }
  console.log(check ? 'app icons up to date' : 'app icons written')
}
