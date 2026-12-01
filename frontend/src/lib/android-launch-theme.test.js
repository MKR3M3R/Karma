// The first frame of the Android app is native, before the page exists: the launch theme's
// splash. It was the old green mark and only the page's boot screen was violet, so the app
// opened green and then switched. These hold the launch theme to Karma's violet; the splash
// pictures themselves (res/drawable*/splash.png) were recoloured from the same dark paper.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const res = p => readFileSync(new URL('../../android/app/src/main/res/' + p, import.meta.url), 'utf8')
const launch = res('values/styles.xml').match(/<style name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/)[0]

describe('the Android launch theme', () => {
  it('shows the violet icon on the brand dark in the Android 12+ splash', () => {
    expect(launch).toContain('<item name="windowSplashScreenBackground">#FF0C0E12</item>')
    expect(launch).toContain('<item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_violet</item>')
    expect(res('values/app_icons.xml')).toContain('<color name="ic_launcher_violet_background">#bf5af2</color>')
  })
  it('keeps the older splash picture on the same dark paper, with no lime in the theme', () => {
    expect(launch).toContain('<item name="android:background">@drawable/splash</item>')
    expect(launch.toLowerCase()).not.toContain('a3e635')
  })
  it('still offers every accent choice, Lime green included', () => {
    const styles = res('values/styles.xml')
    for (const n of ['Brand', 'Lime', 'Sky', 'Orange', 'Violet', 'Pink', 'Red', 'Teal', 'Gold']) expect(styles).toContain(`<style name="Accent.${n}"`)
    expect(styles).toContain('<item name="colorAccent">#a3e635</item>')
  })
})
