// @vitest-environment happy-dom
// The Wear OS set menu: a set's kind (warm-up, drop set, to failure) goes to the phone by the set's id,
// and comes back in the snapshot's rows.
import { beforeEach, describe, expect, it } from 'vitest'
import { buildSnapshot, setWatchKind, _resetWatchSync } from './watch-sync.js'

beforeEach(() => { localStorage.clear(); _resetWatchSync() })

const S1 = () => ({
  unit: 'kg', restSec: 90, workouts: [], routines: [],
  active: { id: 'w1', start: 1, cur: 0, entries: [
    { id: '0025', target: null, sets: [{ w: 60, r: 8, done: false, sid: 'a' }, { w: 60, r: 8, done: true, sid: 'b' }] },
  ] },
})

describe('setWatchKind', () => {
  it('marks a set as a warm-up and back, and as a drop set and to failure', () => {
    const S = S1()
    expect(setWatchKind(S, { sid: 'a', warmup: true })).toBe(true)
    expect(S.active.entries[0].sets[0]).toMatchObject({ phase: 'warmup', warmup: true })
    expect(setWatchKind(S, { sid: 'a', warmup: false })).toBe(true)
    expect(S.active.entries[0].sets[0].phase).toBe('work')
    expect(S.active.entries[0].sets[0].warmup).toBeUndefined()
    expect(setWatchKind(S, { sid: 'a', drop: true, failure: true })).toBe(true)
    expect(S.active.entries[0].sets[0]).toMatchObject({ type: 'dropset', failure: true })
    expect(setWatchKind(S, { sid: 'a', drop: false, failure: false })).toBe(true)
    expect(S.active.entries[0].sets[0].type).toBeUndefined()
    expect(S.active.entries[0].sets[0].failure).toBeUndefined()
  })

  it('a warm-up is never a drop set or to failure', () => {
    const S = S1()
    setWatchKind(S, { sid: 'a', drop: true, failure: true })
    setWatchKind(S, { sid: 'a', warmup: true })
    expect(S.active.entries[0].sets[0].type).toBeUndefined()
    expect(S.active.entries[0].sets[0].failure).toBeUndefined()
  })

  it('leaves done sets, unknown ids and a saved workout alone; says nothing changed when nothing did', () => {
    const S = S1()
    expect(setWatchKind(S, { sid: 'b', warmup: true })).toBe(false)
    expect(setWatchKind(S, { sid: 'nope', warmup: true })).toBe(false)
    expect(setWatchKind(S, { sid: 'a' })).toBe(false)
    expect(setWatchKind(S, { sid: 'a', failure: false })).toBe(false)
    expect(setWatchKind({ ...S, active: { ...S.active, editingWorkoutId: 'x' } }, { sid: 'a', warmup: true })).toBe(false)
    expect(setWatchKind({}, { sid: 'a', warmup: true })).toBe(false)
  })
})

describe('the snapshot carries the kinds', () => {
  it('drop and failure only when on', () => {
    const S = S1()
    S.active.entries[0].sets[0].type = 'dropset'
    S.active.entries[0].sets[0].failure = true
    const rows = buildSnapshot(S).active.entries[0].sets
    expect(rows[0]).toMatchObject({ drop: true, failure: true })
    expect('drop' in rows[1]).toBe(false)
    expect('failure' in rows[1]).toBe(false)
  })
})

describe('idempotence of the watch\'s set changes', () => {
  it('the same event again changes nothing, whatever arrives between', async () => {
    const { addWatchSet, removeWatchSet } = await import('./watch-sync.js')
    const S = S1()
    expect(setWatchKind(S, { sid: 'a', warmup: true, drop: false })).toBe(true)
    const once = JSON.stringify(S.active)
    expect(setWatchKind(S, { sid: 'a', warmup: true, drop: false })).toBe(false)
    expect(JSON.stringify(S.active)).toBe(once)
    expect(addWatchSet(S, { sid: 'n1', exId: '0025', entryIdx: 0, after: 'a' })).toBe(true)
    expect(addWatchSet(S, { sid: 'n1', exId: '0025', entryIdx: 0, after: 'a' })).toBe(false)
    expect(removeWatchSet(S, { sid: 'n1' })).toBe(true)
    expect(removeWatchSet(S, { sid: 'n1' })).toBe(false)
    expect(S.active.entries[0].sets.map(r => r.sid)).toEqual(['a', 'b'])
  })
})

describe('a setting event from the watch', () => {
  it('changes the phone\'s watch choices, and the app\'s accent through the app, once', async () => {
    const { applyEvents, bindWatchAppActions } = await import('./watch-sync.js')
    const { readWatchPrefs } = await import('./watch-settings.js')
    const seen = []
    bindWatchAppActions({ profile: p => seen.push(p) })
    const done = applyEvents([
      { id: 'e1', type: 'setting', key: 'haptics', value: false },
      { id: 'e2', type: 'setting', key: 'accent', value: 'teal' },
      { id: 'e3', type: 'setting', key: 'accent', value: 'nope' },
    ], () => S1(), Date.now())
    expect(done).toEqual(expect.arrayContaining(['e1', 'e2']))
    expect(readWatchPrefs().restHaptics).toBe(false)
    expect(seen).toEqual([{ accent: 'teal' }])
  })
})
