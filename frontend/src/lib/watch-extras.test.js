// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { buildExtras, fitExtras, settingChange, EXTRAS_MAX } from './watch-extras.js'
import { ACCENTS } from './format.js'
import { LANGS } from './i18n-core.js'

beforeEach(() => localStorage.clear())

describe('the settings section', () => {
  it('carries the watch choices, the accent and language, and what each can be', () => {
    const x = buildExtras({ accent: 'sky', lang: 'pt-BR' }, 1234)
    expect(x).toMatchObject({ v: 1, now: 1234 })
    expect(x.settings).toMatchObject({ haptics: true, crown: 'reps', accent: 'sky', lang: 'pt-BR' })
    expect(x.settings.show).toMatchObject({ clip: true, rest: 'ring' })
    expect(x.settings.accents.map(a => a.id)).toEqual(Object.keys(ACCENTS))
    expect(x.settings.accents.find(a => a.id === 'violet')).toEqual({ id: 'violet', hex: '#bf5af2', ink: '#0c0e12' })
    expect(x.settings.langs.length).toBe(Object.keys(LANGS).length)
  })
  it('is small', () => expect(JSON.stringify(buildExtras({})).length).toBeLessThan(2000))
})

describe('fitExtras', () => {
  it('leaves a small one alone and drops whole sections, never the settings, from a big one', () => {
    expect(JSON.parse(fitExtras(buildExtras({}))).settings).toBeTruthy()
    const big = { ...buildExtras({}), meals: 'x'.repeat(EXTRAS_MAX), notes: ['a'] }
    const out = JSON.parse(fitExtras(big))
    expect(out.settings).toBeTruthy()
    expect(out.meals).toBeUndefined()
    expect(fitExtras(big).length).toBeLessThanOrEqual(EXTRAS_MAX)
  })
})

describe('settingChange', () => {
  it('maps the offered settings', () => {
    expect(settingChange({ key: 'haptics', value: false })).toEqual({ prefs: { restHaptics: false } })
    expect(settingChange({ key: 'crown', value: 'weight' })).toEqual({ prefs: { crown: 'weight' } })
    expect(settingChange({ key: 'show.hr', value: false })).toEqual({ prefs: { show: { hr: false } } })
    expect(settingChange({ key: 'show.rest', value: 'plain' })).toEqual({ prefs: { show: { rest: 'plain' } } })
    expect(settingChange({ key: 'accent', value: 'teal' })).toEqual({ profile: { accent: 'teal' } })
    expect(settingChange({ key: 'lang', value: 'de' })).toEqual({ profile: { lang: 'de', langAuto: false } })
  })
  it('refuses anything else', () => {
    for (const ev of [null, {}, { key: 'haptics', value: 'yes' }, { key: 'crown', value: 'x' }, { key: 'show.nope', value: true },
      { key: 'show.rest', value: 'ring2' }, { key: 'accent', value: '__proto__' }, { key: 'accent', value: 'custom' },
      { key: 'lang', value: 'xx' }, { key: 'lang', value: 'constructor' }, { key: 'theme', value: 'dark' }]) {
      expect(settingChange(ev)).toBeNull()
    }
  })
})
