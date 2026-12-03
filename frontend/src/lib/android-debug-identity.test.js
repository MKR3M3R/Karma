// The sideload debug APK (what Karma is tried with on a phone) must open as Karma: its name and
// its default icon. It showed "openGym Test" and the old green icon, because the debug overlay
// named it so and the default launcher icon was never recoloured. The fix is a sideloadDebug
// overlay (highest priority, so no other build changes); these hold it, and hold what must stay.
// The overlay's icon is now Karma's own (the new K, drawn by scripts/app-icons.mjs), not violet.
import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = p => new URL('../../android/app/src/' + p, import.meta.url)
const text = p => readFileSync(src(p), 'utf8')
const bytes = p => readFileSync(src(p))
const DENSITIES = ['ldpi', 'mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']

describe('the sideload debug APK is Karma', () => {
  it('is named Karma, in the app label and the launcher activity label', () => {
    const s = text('sideloadDebug/res/values/strings.xml')
    expect(s).toContain('<string name="app_name">Karma</string>')
    expect(s).toContain('<string name="title_activity_main">Karma</string>')
    expect(s.replace(/<!--[\s\S]*?-->/g, '')).not.toMatch(/openGym/)
  })
  it('has no other name for the app in a language folder that could win over it', () => {
    for (const lang of ['it', 'pt', 'pt-rBR', 'ar', 'de', 'es', 'fr', 'ko', 'pl', 'ru', 'sv', 'th', 'tr', 'uk', 'zh-rCN', 'zh-rTW', 'bn', 'hi', 'hu']) {
      for (const f of ['strings.xml', 'voice_strings.xml']) {
        const p = `main/res/values-${lang}/${f}`
        if (existsSync(src(p))) expect(text(p), p).not.toMatch(/name="(app_name|title_activity_main)"/)
      }
    }
  })
  it('carries the Karma icon under the default icon\'s name, adaptive and for every density', () => {
    // The default launcher icon is Karma's (scripts/app-icons.mjs draws it); this overlay holds the
    // same files so the debug build can never fall back to another icon.
    for (const n of ['ic_launcher', 'ic_launcher_round']) {
      const x = text(`sideloadDebug/res/mipmap-anydpi-v26/${n}.xml`)
      expect(x).toContain('@mipmap/ic_launcher_background')
      expect(x).toContain('@mipmap/ic_launcher_foreground')
      expect(x).toContain('@drawable/ic_launcher_monochrome')
      expect(x).not.toContain('violet')
    }
    for (const d of DENSITIES) {
      expect(bytes(`sideloadDebug/res/mipmap-${d}/ic_launcher.png`).equals(bytes(`main/res/mipmap-${d}/ic_launcher.png`)), d).toBe(true)
      expect(bytes(`sideloadDebug/res/mipmap-${d}/ic_launcher_round.png`).equals(bytes(`main/res/mipmap-${d}/ic_launcher_round.png`)), d + ' round').toBe(true)
    }
    // Violet stays one of the alternate icons.
    expect(text('main/res/values/app_icons.xml')).toContain('<color name="ic_launcher_violet_background">#bf5af2</color>')
  })
})

describe('what stays as it was', () => {
  it('keeps the ".test" package suffix, so the debug build installs next to a store copy', () => {
    const g = text('../build.gradle')
    expect(g).toMatch(/debug \{[^}]*applicationIdSuffix "\.test"/)
    expect(g).toContain('applicationId "ch.duartesantos.opengym"')
  })
  it('keeps every icon choice and the default alias', () => {
    const m = text('main/AndroidManifest.xml')
    for (const n of ['ic_launcher', 'ic_launcher_light', 'ic_launcher_mono', 'ic_launcher_neon', 'ic_launcher_sky', 'ic_launcher_orange', 'ic_launcher_pink', 'ic_launcher_violet', 'ic_launcher_halloween', 'ic_launcher_christmas']) {
      expect(m, n).toContain(`android:icon="@mipmap/${n}"`)
    }
    expect(text('main/res/values/strings.xml')).toContain('<string name="app_name">Karma</string>')
  })
  it('leaves the other debug builds\' names and the release icon to their own files', () => {
    expect(text('debug/res/values/strings.xml')).toContain('openGym Test')
    expect(text('offline/res/values/strings.xml')).toContain('openGym Offline')
    expect(existsSync(src('sideloadDebug/res/values/colors.xml'))).toBe(false)
  })
})
