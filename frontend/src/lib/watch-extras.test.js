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
  it('is small', () => expect(JSON.stringify(buildExtras({})).length).toBeLessThan(4000))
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

import { bodySection, logWatchMeasure } from './watch-extras.js'

const T0 = new Date('2026-12-09T10:00:00').getTime()
const SB = (over = {}) => ({
  unit: 'kg', measurementEnabled: ['waist', 'bodyFat', 'bpSys', 'bpDia', 'pulse'], customMeasurements: [], targetW: 78,
  bodyweight: [{ d: '2026-12-01', w: 81.04 }, { d: '2026-12-08', w: 80.2 }],
  measurements: [{ d: '2026-12-01', t: 1, waist: 88 }], ...over,
})

describe('the body section', () => {
  it('lists weigh-ins newest first, the goal, and the latest of each tracked field, never the blood pressure pair', () => {
    const b = bodySection(SB())
    expect(b.weights).toEqual([{ d: '2026-12-08', w: 80.2 }, { d: '2026-12-01', w: 81 }])
    expect(b).toMatchObject({ unit: 'kg', target: 78 })
    expect(b.fields.map(f => f.key)).toEqual(['waist', 'bodyFat'])
    expect(b.fields[0]).toMatchObject({ unit: 'cm', value: 88, d: '2026-12-01' })
    expect(b.fields[1].value).toBeNull()
  })
  it('shows lengths in inches for a profile that measures in them', () => {
    const b = bodySection(SB({ measureUnit: 'in' }))
    expect(b.fields[0]).toMatchObject({ unit: 'in', value: 34.6 })
  })
  it('stays small with a long history', () => {
    const many = Array.from({ length: 900 }, (_, i) => ({ d: `2025-01-${String((i % 28) + 1).padStart(2, '0')}`, w: 80 }))
    expect(JSON.stringify(bodySection(SB({ bodyweight: many }))).length).toBeLessThan(4000)
  })
})

describe('logWatchMeasure', () => {
  it('writes the field into the day, in the unit the watch showed, and leaves the rest', () => {
    const S = SB({ measureUnit: 'in' })
    expect(logWatchMeasure(S, { key: 'waist', value: 34, at: T0 })).toBe(true)
    const today = S.measurements.find(e => e.d === '2026-12-09')
    expect(today.waist).toBeCloseTo(86.4, 1)
    expect(S.measurements.find(e => e.d === '2026-12-01').waist).toBe(88)
    expect(logWatchMeasure(S, { key: 'waist', value: 34, at: T0 })).toBe(false)
  })
  it('adds to a day that has others', () => {
    const S = SB()
    logWatchMeasure(S, { key: 'waist', value: 87, at: T0 })
    expect(logWatchMeasure(S, { key: 'bodyFat', value: 18.5, at: T0 + 1000 })).toBe(true)
    const today = S.measurements.filter(e => e.d === '2026-12-09')
    expect(today.length).toBe(1)
    expect(today[0]).toMatchObject({ waist: 87, bodyFat: 18.5 })
  })
  it('refuses what the phone would: untracked or paired fields, out of range, nonsense', () => {
    const S = SB()
    for (const ev of [{ key: 'neck', value: 40, at: T0 }, { key: 'bpSys', value: 120, at: T0 }, { key: 'bodyFat', value: 140, at: T0 },
      { key: 'waist', value: -3, at: T0 }, { key: 'waist', value: 'x', at: T0 }, { key: 'waist', value: 80 }, null, {}]) {
      expect(logWatchMeasure(S, ev)).toBe(false)
    }
    expect(S.measurements.length).toBe(1)
  })
})

import { journalSection, setWatchDayNote } from './watch-extras.js'

describe('the diary section', () => {
  const S = { dayNotes: { '2026-12-08': { tag: 'sick', text: 'Flu', _ts: 1 }, '2026-12-01': { text: 'Away', _ts: 1 }, '2026-11-20': { _ts: 5 } } }
  it('lists the quick picks, today\'s note, and the last notes, newest first, without cleared ones', () => {
    const j = journalSection(S, '2026-12-09')
    expect(j.tags.map(x => x.id)).toEqual(['sick', 'travel', 'rest', 'injured'])
    expect(j.note).toBeNull()
    expect(j.notes).toEqual([{ d: '2026-12-08', tag: 'sick', text: 'Flu' }, { d: '2026-12-01', text: 'Away' }])
    expect(journalSection(S, '2026-12-08').note).toEqual({ tag: 'sick', text: 'Flu' })
  })
  it('copes with no notes at all', () => expect(journalSection({}, '2026-12-09')).toMatchObject({ note: null, notes: [] }))
})

describe('setWatchDayNote', () => {
  const today = () => new Date().toISOString().slice(0, 10)
  it('sets a quick pick, a line, changes it, and clears it, once each', () => {
    const S = {}
    const d = new Date(); const iso = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
    expect(setWatchDayNote(S, { d: iso, tag: 'rest' }, 10)).toBe(true)
    expect(S.dayNotes[iso]).toEqual({ tag: 'rest', _ts: 10 })
    expect(setWatchDayNote(S, { d: iso, tag: 'rest' }, 11)).toBe(false)
    expect(setWatchDayNote(S, { d: iso, tag: 'rest', text: ' Deload ' }, 12)).toBe(true)
    expect(S.dayNotes[iso]).toEqual({ tag: 'rest', text: 'Deload', _ts: 12 })
    expect(setWatchDayNote(S, { d: iso }, 13)).toBe(true)
    expect(S.dayNotes[iso]).toEqual({ _ts: 13 })
    expect(setWatchDayNote(S, { d: iso }, 14)).toBe(false)
    expect(today()).toBeTruthy()
  })
  it('refuses a future day, an unknown pick, a bad date', () => {
    const S = {}
    for (const ev of [{ d: '2999-01-01', tag: 'sick' }, { d: '2026-12-01', tag: 'party' }, { d: 'x', tag: 'sick' }, null, {}]) {
      expect(setWatchDayNote(S, ev)).toBe(false)
    }
    expect(S.dayNotes).toBeUndefined()
  })
})
