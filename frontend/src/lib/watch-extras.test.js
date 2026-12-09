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

import { foodSection, logWatchMeal, setWatchWater } from './watch-extras.js'

const meal = (d, slot, name, amt, per, _ts = 1) => ({ d, slot, items: [{ name, base: 'g', amt, per }], _ts })
const SF = () => ({
  nutritionProfile: { kcal: 2400, p: 150, water: 3000 },
  nutritionMeals: {
    a: meal('2026-12-09', 'breakfast', 'Oats', 80, { kcal: 380, p: 13, c: 66, f: 7 }, 5),
    b: meal('2026-12-09', 'lunch', 'Rice', 200, { kcal: 130, p: 2.7, c: 28, f: 0.3 }, 6),
    c: meal('2026-12-08', 'dinner', 'Oats', 60, { kcal: 380, p: 13, c: 66, f: 7 }, 3),
    d: meal('2026-12-07', 'snack', 'Banana', 120, { kcal: 89, p: 1.1, c: 23, f: 0.3 }, 2),
  },
  nutritionWater: { '2026-12-09': { ml: 750, _ts: 1 } },
})

describe('the food section', () => {
  it('has today\'s totals beside the targets, water, the slots, and the last distinct foods', () => {
    const f = foodSection(SF(), '2026-12-09')
    expect(f.totals.kcal).toBe(Math.round(380 * 0.8) + Math.round(130 * 2))
    expect(f.targets).toEqual({ kcal: 2400, p: 150, c: null, f: null, water: 3000 })
    expect(f.water).toBe(750)
    expect(f.slots.map(s => s.slot)).toEqual(['breakfast', 'lunch', 'dinner', 'snack'])
    expect(f.slots[0]).toMatchObject({ kcal: 304, n: 1 })
    expect(f.recent.map(r => r.name)).toEqual(['Rice', 'Oats', 'Banana'])
    expect(f.recent[1].amt).toBe(80)
    expect(f.labels.kcal).toBeTruthy()
  })
  it('has no targets when none were set, and nothing for a day with nothing', () => {
    const f = foodSection({}, '2026-12-09')
    expect(f.targets).toBeNull()
    expect(f.totals.kcal).toBe(0)
    expect(f.recent).toEqual([])
  })
  it('stays small with a long diary', () => {
    const many = {}
    for (let i = 0; i < 600; i++) many['m' + i] = meal('2026-11-' + String((i % 28) + 1).padStart(2, '0'), 'snack', 'Food ' + i, 100, { kcal: 100, p: 1, c: 1, f: 1 }, i)
    expect(JSON.stringify(foodSection({ nutritionMeals: many }, '2026-12-09')).length).toBeLessThan(3000)
  })
})

describe('logWatchMeal and setWatchWater', () => {
  const item = { name: 'Oats', base: 'g', amt: 80, per: { kcal: 380, p: 13, c: 66, f: 7 } }
  it('writes one meal per event, once, as the phone writes its own', () => {
    const S = {}
    expect(logWatchMeal(S, { id: 'ev-1', d: '2026-12-09', slot: 'lunch', item }, 99)).toBe(true)
    expect(S.nutritionMeals['wm-ev-1']).toMatchObject({ d: '2026-12-09', slot: 'lunch', _ts: 99 })
    expect(logWatchMeal(S, { id: 'ev-1', d: '2026-12-09', slot: 'lunch', item }, 100)).toBe(false)
    expect(logWatchMeal(S, { id: 'ev-2', d: '2026-12-09', slot: 'lunch', item }, 100)).toBe(true)
    expect(Object.keys(S.nutritionMeals).length).toBe(2)
  })
  it('refuses a future day, an unknown slot, a bad item', () => {
    const S = {}
    for (const ev of [{ id: 'x', d: '2999-01-01', slot: 'lunch', item }, { id: 'x', d: '2026-12-09', slot: 'brunch', item },
      { id: 'x', d: '2026-12-09', slot: 'lunch', item: { name: 'Oats' } }, { id: 'x', d: '2026-12-09', slot: 'lunch', item: { ...item, amt: -5 } },
      { d: '2026-12-09', slot: 'lunch', item }, null]) {
      expect(logWatchMeal(S, ev)).toBe(false)
    }
    expect(S.nutritionMeals).toBeUndefined()
  })
  it('sets the day\'s water to the total the watch said, the same total twice changes nothing', () => {
    const S = SF()
    expect(setWatchWater(S, { d: '2026-12-09', ml: 1000 })).toBe(true)
    expect(S.nutritionWater['2026-12-09'].ml).toBe(1000)
    expect(setWatchWater(S, { d: '2026-12-09', ml: 1000 })).toBe(false)
    expect(setWatchWater(S, { d: '2026-12-09', ml: 0 })).toBe(true)
    for (const ev of [{ d: '2026-12-09', ml: -1 }, { d: '2026-12-09', ml: 99999 }, { d: '2999-01-01', ml: 5 }, { d: 'x', ml: 5 }, { d: '2026-12-09', ml: 'a' }]) {
      expect(setWatchWater(S, ev)).toBe(false)
    }
  })
})

import { mobilitySection, logWatchMobility } from './watch-extras.js'

const SM = () => ({
  mobilityRoutines: {
    r1: { name: 'Morning', items: [{ id: 'mob-neck-rotations' }, { name: 'My stretch', sec: 45, sets: 2 }], _ts: 1 },
    r2: { name: 'Empty', items: [], _ts: 1 },
    r3: { _ts: 4 },
  },
  mobilitySessions: { s1: { d: '2026-12-08', min: 12, items: [{ name: 'x', done: true }], routineName: 'Morning', _ts: 2 }, s0: { d: '2026-11-01', min: 5, items: [], _ts: 1 } },
})

describe('the mobility section', () => {
  it('lists usable routines with each dose worked out, the week, and the last sessions', () => {
    const m = mobilitySection(SM(), '2026-12-09', 'en')
    expect(m.routines.map(r => r.name)).toEqual(['Morning'])
    expect(m.routines[0].min).toBeGreaterThan(0)
    expect(m.routines[0].items[0]).toMatchObject({ id: 'mob-neck-rotations', name: 'Neck rotations', reps: 8, sets: 1, sides: true })
    expect(m.routines[0].items[1]).toMatchObject({ name: 'My stretch', sec: 45, sets: 2, sides: false })
    expect(m.week).toEqual({ sessions: 1, days: 1, minutes: 12 })
    expect(m.recent[0]).toEqual({ d: '2026-12-08', min: 12, name: 'Morning' })
  })
  it('names exercises in the phone\'s language when it has it', () => {
    const pt = mobilitySection(SM(), '2026-12-09', 'pt')
    expect(pt.routines[0].items[0].name).not.toBe('')
  })
  it('copes with nothing', () => expect(mobilitySection({}, '2026-12-09')).toMatchObject({ routines: [], recent: [] }))
})

describe('logWatchMobility', () => {
  const ev = (over = {}) => ({ id: 'ev-9', d: '2026-12-09', min: 11, routineId: 'r1', routineName: 'Morning', items: [{ id: 'mob-neck-rotations', reps: 8, done: true }, { name: 'My stretch', sec: 45, sets: 2, done: false }], ...over })
  it('saves one session per event, with what was done and what was skipped', () => {
    const S = SM()
    expect(logWatchMobility(S, ev(), 77)).toBe(true)
    const s = S.mobilitySessions['wmob-ev-9']
    expect(s).toMatchObject({ d: '2026-12-09', min: 11, routineName: 'Morning', _ts: 77 })
    expect(s.items.map(i => i.done)).toEqual([true, false])
    expect(logWatchMobility(S, ev(), 78)).toBe(false)
    expect(Object.keys(S.mobilitySessions).length).toBe(3)
  })
  it('refuses a future day, no time, nothing done, no id', () => {
    const S = SM()
    for (const e of [ev({ d: '2999-01-01' }), ev({ min: 0 }), ev({ items: [{ name: 'a', done: false }] }), ev({ id: undefined }), null]) {
      expect(logWatchMobility(S, e)).toBe(false)
    }
    expect(Object.keys(S.mobilitySessions).length).toBe(2)
  })
})

import { progressSection } from './watch-extras.js'

describe('the progress section', () => {
  const SP = () => ({
    unit: 'kg',
    goals: { g1: { type: 'workouts', target: 3, from: '2026-11-01', _ts: 1 }, g2: { type: 'bogus', target: 1, from: '2026-11-01', _ts: 1 } },
    workouts: [{ d: '2026-12-08', id: 'w1', name: 'A', entries: [] }, { d: '2026-12-02', id: 'w2', name: 'B', entries: [] }],
    bodyweight: [{ d: '2026-12-01', w: 81 }, { d: '2026-12-08', w: 80.2 }],
  })
  it('works out each goal with the phone\'s own rules and sums the last 7, 30 and 90 days', () => {
    const p = progressSection(SP(), '2026-12-09')
    expect(p.goals.length).toBe(1)
    expect(p.goals[0]).toMatchObject({ id: 'g1', kind: 'week', target: 3, reached: false })
    expect(p.goals[0].weeks.length).toBe(8)
    expect(p.goals[0].title).toBeTruthy()
    expect(p.ranges.map(r => r.r)).toEqual(['7d', '30d', '90d'])
    expect(p.ranges[0]).toMatchObject({ workouts: 1, weight: null })
    expect(p.ranges[1]).toMatchObject({ workouts: 2, weight: -0.8 })
    expect(p.labels.workouts).toBeTruthy()
  })
  it('copes with nothing', () => expect(progressSection({}, '2026-12-09')).toMatchObject({ goals: [], ranges: expect.any(Array) }))
  it('stays small', () => expect(JSON.stringify(progressSection(SP(), '2026-12-09')).length).toBeLessThan(2500))
})
