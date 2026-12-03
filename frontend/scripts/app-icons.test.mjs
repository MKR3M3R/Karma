/* The alternate home-screen icons: every file scripts/app-icons.mjs owns is there, the size each
 * platform wants, and drawn the way the script draws it today; and the native projects list the
 * same icons as src/lib/app-icon-variants.js, or the picker would offer one the phone has not got. */
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { inflateSync } from 'node:zlib'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CORNER, DENSITIES, IOS_SIZE, PLACE, PREVIEW, ROOT, draw, files, glyph, monochrome, pngInfo, placed, scene } from './app-icons.mjs'
import { APP_ICON_VARIANTS } from '../src/lib/app-icon-variants.js'

const read = rel => readFileSync(join(ROOT, rel), 'utf8')
const ALT = APP_ICON_VARIANTS.filter(v => v.id !== 'default')
const RES = 'android/app/src/main/res'

describe('generated icon files', () => {
  it('are all committed', () => {
    const missing = files().map(([rel]) => rel).filter(rel => !existsSync(join(ROOT, rel)))
    expect(missing).toEqual([])
  })

  it('have the sizes each platform wants', () => {
    for (const v of APP_ICON_VARIANTS) {
      const preview = join(ROOT, `public/app-icons/${v.id}.png`)
      expect(pngInfo(readFileSync(preview))).toMatchObject({ width: PREVIEW, height: PREVIEW })
      expect(statSync(preview).size, v.id).toBeLessThanOrEqual(30 * 1024)
    }
    for (const v of ALT) {
      // Apple turns down an app icon with an alpha channel.
      const ios = readFileSync(join(ROOT, `ios/App/App/Assets.xcassets/${v.ios}.appiconset/icon-1024.png`))
      expect(pngInfo(ios)).toEqual({ width: IOS_SIZE, height: IOS_SIZE, alpha: false })
      const set = JSON.parse(read(`ios/App/App/Assets.xcassets/${v.ios}.appiconset/Contents.json`))
      expect(set.images).toEqual([{ filename: 'icon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }])
      for (const [dpi, f] of Object.entries(DENSITIES)) {
        const png = name => pngInfo(readFileSync(join(ROOT, `${RES}/mipmap-${dpi}/${name}.png`)))
        expect(png(`ic_launcher_${v.id}`)).toMatchObject({ width: Math.round(48 * f), alpha: false })
        expect(png(`ic_launcher_${v.id}_round`)).toMatchObject({ width: Math.round(48 * f), alpha: true })
        expect(png(`ic_launcher_${v.id}_foreground`)).toMatchObject({ width: Math.round(108 * f) })
      }
      expect(read(`${RES}/mipmap-anydpi-v26/ic_launcher_${v.id}.xml`)).toContain(`@mipmap/ic_launcher_${v.id}_foreground`)
      expect(read(`${RES}/values/app_icons.xml`)).toContain(`<color name="ic_launcher_${v.id}_background">${v.bg}</color>`)
    }
  })

  it('match a fresh draw (the small ones; --check compares them all)', () => {
    for (const v of APP_ICON_VARIANTS) {
      expect(readFileSync(join(ROOT, `public/app-icons/${v.id}.png`)).equals(draw(v, PREVIEW)), v.id).toBe(true)
    }
    const sky = APP_ICON_VARIANTS.find(v => v.id === 'sky')
    expect(readFileSync(join(ROOT, `${RES}/mipmap-mdpi/ic_launcher_sky_round.png`)).equals(draw(sky, 48, { round: true }))).toBe(true)
    // The hand-made one goes through its own renderer, round cut included.
    const hw = APP_ICON_VARIANTS.find(v => v.id === 'halloween')
    expect(readFileSync(join(ROOT, `${RES}/mipmap-mdpi/ic_launcher_halloween_round.png`)).equals(draw(hw, 48, { round: true }))).toBe(true)
  })
})

describe('the Karma K', () => {
  const brand = [
    [[110, 72], [218, 72], [153, 207], [48, 286]],
    [[264, 72], [458, 72], [273, 224], [174, 224]],
    [[165, 268], [270, 268], [132, 448], [28, 448]],
    [[292, 268], [378, 268], [488, 448], [366, 448]],
  ]
  const DEFAULT = APP_ICON_VARIANTS.find(v => v.id === 'default')
  const rgbAt = (buf, w, x, y, ch) => {
    // The PNG is one deflated IDAT with filter 0 rows, as this script writes it.
    const raw = inflateSync(Buffer.concat(idats(buf)))
    const o = y * (w * ch + 1) + 1 + x * ch
    return [...raw.subarray(o, o + ch)]
  }
  const idats = buf => {
    const out = []
    for (let p = 8; p < buf.length;) {
      const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8)
      if (type === 'IDAT') out.push(buf.subarray(p + 8, p + 8 + len))
      p += 12 + len
    }
    return out
  }

  it('is the brand file\'s geometry, to the unit', () => {
    expect(glyph()).toEqual(brand)
    expect(read('resources/karma-symbol.svg')).toContain('fill="#7C3AED"')
  })

  it('sits in the icon the way the brand\'s app icon places it: 21/32 of the grid, centred', () => {
    expect(PLACE).toEqual({ scale: 21 / 32, offset: 88 })
    const [xs, ys] = [placed().flat().map(p => p[0]), placed().flat().map(p => p[1])]
    expect([Math.min(...xs), Math.max(...xs)].map(Math.round)).toEqual([106, 408])
    expect([Math.min(...ys), Math.max(...ys)].map(Math.round)).toEqual([135, 382])
    // The brand's grid is what is centred; the ink of the K itself sits 2 units right of it.
    expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 256)).toBeLessThan(3)
  })

  it('the default icon is #7C3AED running to #4C1D95 with a #EEF1F6 K', () => {
    expect(DEFAULT).toMatchObject({ bg: '#7c3aed', bg2: '#4c1d95', fg: '#eef1f6' })
    const icon = draw(DEFAULT, 512)
    expect(rgbAt(icon, 512, 0, 0, 3)).toEqual([124, 58, 237])          // top left: #7C3AED
    expect(rgbAt(icon, 512, 511, 511, 3)).toEqual([76, 29, 149])       // bottom right: #4C1D95
    expect(rgbAt(icon, 512, 190, 160, 3)).toEqual([238, 241, 246])     // inside the K: #EEF1F6
  })

  it('the legacy launcher icon is a rounded square, the round one a circle, both with alpha', () => {
    const legacy = draw(DEFAULT, 192, { radius: CORNER })
    expect(pngInfo(legacy).alpha).toBe(true)
    expect(rgbAt(legacy, 192, 0, 0, 4)[3]).toBe(0)                       // the corner is cut
    expect(rgbAt(legacy, 192, 96, 2, 4)[3]).toBe(255)
    const round = draw(DEFAULT, 192, { round: true })
    expect(rgbAt(round, 192, 3, 3, 4)[3]).toBe(0)
  })

  it('the adaptive layers: a gradient with no alpha, and the K alone on transparent', () => {
    const bg = draw(DEFAULT, 108, { layer: 'bg' }), fg = draw(DEFAULT, 108, { layer: 'fg' })
    expect(pngInfo(bg).alpha).toBe(false)
    expect(pngInfo(fg).alpha).toBe(true)
    expect(rgbAt(fg, 108, 2, 2, 4)[3]).toBe(0)
    expect(rgbAt(fg, 108, 40, 34, 4)).toEqual([238, 241, 246, 255])
    // The K stays inside the 66 dp circle Android promises to keep visible, in the 72 dp it shows.
    const reach = Math.max(...placed().flat().map(([x, y]) => Math.hypot(x - 256, y - 256)))
    expect(reach).toBeLessThan(256 * 66 / 72)
  })

  it('the themed (monochrome) icon is the same K, in white, in the 108 dp layer', () => {
    const x = monochrome(placed())
    expect(x).toContain('android:fillColor="#FFFFFFFF"')
    expect(x).toContain('android:viewportWidth="768"')
    expect((x.match(/M/g) || []).length).toBe(4)   // one path per polygon
    expect(read(`${RES}/drawable/ic_launcher_monochrome.xml`)).toBe(x)
    for (const rel of ['ic_launcher', 'ic_launcher_round']) {
      expect(read(`${RES}/mipmap-anydpi-v26/${rel}.xml`)).toContain('@drawable/ic_launcher_monochrome')
    }
  })

  it('the default icon\'s Android, iOS, PWA and sideload debug files are all there, at the sizes asked', () => {
    for (const [dpi, f] of Object.entries(DENSITIES)) {
      const png = (dir, name) => pngInfo(readFileSync(join(ROOT, `android/app/src/${dir}/res/mipmap-${dpi}/${name}.png`)))
      expect(png('main', 'ic_launcher')).toMatchObject({ width: Math.round(48 * f), alpha: true })
      expect(png('main', 'ic_launcher_round')).toMatchObject({ width: Math.round(48 * f), alpha: true })
      expect(png('main', 'ic_launcher_foreground')).toMatchObject({ width: Math.round(108 * f), alpha: true })
      expect(png('main', 'ic_launcher_background')).toMatchObject({ width: Math.round(108 * f), alpha: false })
      expect(png('sideloadDebug', 'ic_launcher')).toMatchObject({ width: Math.round(48 * f) })
      expect(png('sideloadDebug', 'ic_launcher_round')).toMatchObject({ width: Math.round(48 * f) })
    }
    expect(pngInfo(readFileSync(join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')))).toEqual({ width: 1024, height: 1024, alpha: false })
    expect(pngInfo(readFileSync(join(ROOT, 'public/icon-180.png')))).toMatchObject({ width: 180, alpha: false })
    expect(pngInfo(readFileSync(join(ROOT, 'public/icon-512.png')))).toMatchObject({ width: 512, alpha: false })
  })

  it('the alternate icons draw the same K in their own colours', () => {
    for (const v of ALT.filter(a => !a.art)) {
      const svg = read(`resources/icons/${v.id}.svg`)
      expect(svg, v.id).toContain(`fill="${v.bg}"`)
      expect(svg, v.id).toContain(`fill="${v.fg}"`)
      expect((svg.match(/<polygon/g) || []).length, v.id).toBe(4)
      expect(svg, v.id).not.toContain('<rect x=')   // no trace of the old dumbbell
    }
  })

  it('resources/icon.svg is the default icon as a source for the store icons', () => {
    const svg = read('resources/icon.svg')
    expect(svg).toContain('stop-color="#7c3aed"')
    expect(svg).toContain('stop-color="#4c1d95"')
    expect(svg).toContain('fill="#eef1f6"')
  })
})

describe('node scripts/app-icons.mjs --check', () => {
  // Every committed icon against a fresh draw, the 1024s too (about 20 s, so it runs once, here).
  it('finds nothing out of date', () => {
    const out = execFileSync(process.execPath, [join(ROOT, 'scripts/app-icons.mjs'), '--check'], { encoding: 'utf8' })
    expect(out).toContain('app icons up to date')
  }, 120_000)
})

describe('the Halloween icon', () => {
  const v = APP_ICON_VARIANTS.find(x => x.id === 'halloween')

  it('is a hand-made SVG the renderer knows every piece of', () => {
    expect(v).toMatchObject({ name: 'Halloween', ios: 'AppIcon-Halloween', art: 'resources/icons/halloween.svg' })
    // scene() throws on any element it cannot draw.
    expect(scene(read(v.art)).length).toBeGreaterThan(10)
  })

  it('is dark at the edges, orange on the dumbbell, pale on the moon', () => {
    const shapes = scene(read(v.art))
    const at = (x, y) => shapes.find(s => s.hit(x, y)).color(x, y).map(Math.round)
    expect(at(256, 256)).toEqual([255, 122, 26])   // the bar
    expect(at(90, 110)).toEqual([247, 232, 180])   // the moon's lit side
    const corner = at(10, 500)
    expect(Math.max(...corner)).toBeLessThan(40)
  })

  it('keeps the web and its spider inside the safe zone Android promises', () => {
    // The round mask shows up to 256 from the centre but only guarantees 66 of 72 dp (about 234):
    // in that rim only the two thin moorings may show, not the web itself.
    const shapes = scene(read(v.art))
    let lit = 0
    for (let y = 0; y < 512; y += 2) for (let x = 0; x < 512; x += 2) {
      const d = Math.hypot(x - 256, y - 256)
      if (d >= 234 && d <= 256 && Math.max(...shapes.find(s => s.hit(x, y)).color(x, y)) > 120) lit++
    }
    expect(lit).toBeLessThan(80)
    expect(shapes.find(s => s.hit(294, 178)).color(294, 178).map(Math.round)).toEqual([236, 223, 255])   // the spider
  })
})

describe('the Christmas icon', () => {
  const v = APP_ICON_VARIANTS.find(x => x.id === 'christmas')

  it('is a hand-made SVG the renderer knows every piece of', () => {
    expect(v).toMatchObject({ name: 'Christmas', ios: 'AppIcon-Christmas', android: 'IconChristmas', art: 'resources/icons/christmas.svg' })
    expect(scene(read(v.art)).length).toBeGreaterThan(20)
  })

  it('a lime dumbbell in a Santa hat, wrapped with a red ribbon, on a dark winter night', () => {
    const shapes = scene(read(v.art))
    const at = (x, y) => shapes.find(s => s.hit(x, y)).color(x, y).map(Math.round)
    expect(at(256, 256)).toEqual([163, 230, 53])    // the bar, openGym lime
    expect(at(165, 140)).toEqual([230, 57, 70])     // the hat
    expect(at(357, 300)).toEqual([230, 57, 70])     // the ribbon
    expect(at(150, 164)).toEqual([248, 249, 250])   // the hat's brim
    expect(Math.max(...at(10, 500))).toBeLessThan(40)
  })

  it('keeps everything inside the safe zone Android promises', () => {
    const shapes = scene(read(v.art))
    let lit = 0
    for (let y = 0; y < 512; y += 2) for (let x = 0; x < 512; x += 2) {
      const d = Math.hypot(x - 256, y - 256)
      if (d >= 234 && d <= 256 && Math.max(...shapes.find(s => s.hit(x, y)).color(x, y)) > 120) lit++
    }
    expect(lit).toBe(0)
  })
})

describe('Android launcher aliases', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml')
  const main = manifest.match(/<activity\b[\s\S]*?android:name="\.MainActivity"[\s\S]*?(\/>|<\/activity>)/)[0]
  const aliases = [...manifest.matchAll(/<activity-alias\b([\s\S]*?)<\/activity-alias>/g)].map(m => m[1])
  const launchers = aliases.filter(a => /android\.intent\.category\.LAUNCHER/.test(a))
  const attr = (a, name) => a.match(new RegExp(`android:${name}="([^"]*)"`))?.[1]

  it('MainActivity itself is no launcher entry, so switching never disables the activity', () => {
    expect(main).not.toMatch(/LAUNCHER/)
    expect(main).not.toMatch(/android:enabled="false"/)
  })

  it('has one launcher alias per icon, only the original enabled', () => {
    expect(launchers.map(a => attr(a, 'name'))).toEqual(APP_ICON_VARIANTS.map(v => '.' + v.android))
    for (const a of launchers) {
      const v = APP_ICON_VARIANTS.find(x => '.' + x.android === attr(a, 'name'))
      expect(attr(a, 'targetActivity')).toBe('.MainActivity')
      expect(attr(a, 'exported')).toBe('true')
      expect(a).toMatch(/android\.intent\.action\.MAIN/)
      expect(attr(a, 'enabled')).toBe(v.id === 'default' ? 'true' : 'false')
      const icon = v.id === 'default' ? 'ic_launcher' : `ic_launcher_${v.id}`
      expect(attr(a, 'icon')).toBe(`@mipmap/${icon}`)
      expect(attr(a, 'roundIcon')).toBe(`@mipmap/${icon}_round`)
    }
  })

  it('the plugin knows the same aliases and is registered', () => {
    const java = read('android/app/src/main/java/ch/duartesantos/opengym/AppIcons.java')
    const list = name => JSON.parse('[' + java.match(new RegExp(`${name} = \\{([^}]*)\\}`))[1] + ']')
    expect(list('IDS')).toEqual(APP_ICON_VARIANTS.map(v => v.id))
    expect(list('ALIASES')).toEqual(APP_ICON_VARIANTS.map(v => v.android))
    // In main, not in FlavorPlugins: the sideload and the Play build both have it.
    expect(read('android/app/src/main/java/ch/duartesantos/opengym/MainActivity.java')).toContain('registerPlugin(AppIconPlugin.class);')
  })
})

describe('iOS alternate icons', () => {
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj')

  it('every App build configuration names all alternate icon sets', () => {
    const names = [...pbx.matchAll(/ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = "([^"]*)";/g)].map(m => m[1].split(' '))
    expect(names.length).toBe((pbx.match(/ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;/g) || []).length)
    for (const n of names) expect(n).toEqual(ALT.map(v => v.ios))
    expect(names[0]).toContain('AppIcon-Halloween')
    expect(names[0]).toContain('AppIcon-Christmas')
  })

  it('the plugin is compiled, registered and knows the same sets', () => {
    expect(pbx).toMatch(/\/\* AppIconPlugin\.swift in Sources \*\/,/)
    expect(pbx).toMatch(/\/\* AppIconPlugin\.swift \*\/ = \{isa = PBXFileReference;[^}]*path = AppIconPlugin\.swift;/)
    expect(read('ios/App/App/MainViewController.swift')).toContain('bridge?.registerPluginInstance(AppIconPlugin())')
    const swift = read('ios/App/App/AppIconPlugin.swift')
    const pairs = [...swift.matchAll(/"(\w+)": "(AppIcon-\w+)"/g)].map(m => [m[1], m[2]])
    expect(pairs).toEqual(ALT.map(v => [v.id, v.ios]))
  })
})
