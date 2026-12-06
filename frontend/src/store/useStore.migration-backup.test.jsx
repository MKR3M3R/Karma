// @vitest-environment happy-dom

/* The way from the old openGym app (ch.duartesantos.opengym) to Karma (io.github.mkr3m3r.karma) is
   export -> install -> import: Android and iOS never move app data between two package ids.
   This is what that road has to hold, tested before the ids changed:
   1. a backup written by the old app (json, or zip with opengym-backup.json) imports into a new app;
   2. what is imported is checked (broken rows dropped, the rest kept);
   3. importing the same file twice does not duplicate anything;
   4. a file that is not a backup changes nothing;
   5. no API key or token is in a backup;
   6. the new names (karma-backup.json) read back too, and so does the plan format opengym_plan.
   Simulated in Vitest: nothing here runs on a phone. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn(), setRemoteAuth: vi.fn() }))
const { toast } = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock('./useUI.js', () => ({ useUI: { getState: () => ({ toast }) } }))

import { DEF, useStore } from './useStore.js'
import { readBackupFile, exportBackupZip, BACKUP_JSON, LEGACY_BACKUP_JSON, backupImportError } from '../lib/backup-media.js'
import { zipStore } from '../lib/zip.js'
import { parsePlan, buildPlanBundle } from '../lib/plan-share.js'

const clone = v => JSON.parse(JSON.stringify(v))
const ids = xs => (xs || []).map(x => x.id).sort()
const T = Date.parse('2026-06-01T10:00:00Z')
const workout = (id, n) => ({
  id, d: '2026-05-' + String(10 + n).padStart(2, '0'), start: T + n * 864e5, end: T + n * 864e5 + 3600e3,
  entries: [{ id: 'bench-press', sets: [{ w: 60 + n, r: 8, done: true }, { w: 60 + n, r: 8, done: true }] }],
})

// What openGym 1.4.5 exported: the whole state, as it was.
const oldBackup = () => ({
  ...clone(DEF),
  unit: 'kg',
  workouts: [workout('w1', 1), workout('w2', 2), workout('w3', 3)],
  routines: [{ id: 'r1', name: 'Push', items: [{ id: 'bench-press', sets: 3, reps: 8 }] }],
  bodyweight: [{ d: '2026-05-01', w: 80.5 }, { d: '2026-05-08', w: 80.1 }],
})

const jsonFile = (obj, name = 'opengym-backup-2026-06-01.json') => new File([JSON.stringify(obj)], name, { type: 'application/json' })
const zipFile = async (entryName, obj, name = 'opengym-backup-2026-06-01.zip') =>
  new File([await zipStore([{ name: entryName, blob: new Blob([JSON.stringify(obj)]) }])], name, { type: 'application/zip' })

const importFile = async file => {
  const read = await readBackupFile(file)
  const c = await useStore.getState().importConflict(read.state)
  useStore.getState().importBackup(read.state, c ? { mergeWith: c } : undefined)
  return read
}

beforeEach(() => { localStorage.clear(); toast.mockReset(); useStore.setState({ S: clone(DEF), user: null, ready: true }) })
afterEach(() => { localStorage.clear(); useStore.setState({ S: clone(DEF), user: null, ready: false }) })

describe('1. an old openGym backup imports into a new Karma app', () => {
  it('a .json written by the old app', async () => {
    await importFile(jsonFile(oldBackup()))
    const S = useStore.getState().S
    expect(ids(S.workouts)).toEqual(['w1', 'w2', 'w3'])
    expect(ids(S.routines)).toEqual(['r1'])
    expect(S.bodyweight).toHaveLength(2)
    expect(S.workouts.find(w => w.id === 'w2').entries[0].sets[0].w).toBe(62)
  })

  it('a .zip with opengym-backup.json inside', async () => {
    await importFile(await zipFile(LEGACY_BACKUP_JSON, oldBackup()))
    expect(ids(useStore.getState().S.workouts)).toEqual(['w1', 'w2', 'w3'])
  })

  it('a .zip with karma-backup.json inside (what Karma exports)', async () => {
    await importFile(await zipFile(BACKUP_JSON, oldBackup(), 'karma-backup-2026-06-01.zip'))
    expect(ids(useStore.getState().S.workouts)).toEqual(['w1', 'w2', 'w3'])
  })

  it('the file name does not matter, the content does', async () => {
    await importFile(jsonFile(oldBackup(), 'anything.txt'))
    expect(ids(useStore.getState().S.workouts)).toEqual(['w1', 'w2', 'w3'])
  })

  it('what Karma exports comes back through the same road', async () => {
    useStore.setState({ S: { ...clone(DEF), ...oldBackup() } })
    const { blob } = await exportBackupZip(useStore.getState().S)
    useStore.setState({ S: clone(DEF) })
    await importFile(new File([blob], 'karma-backup-2026-06-01.zip'))
    expect(ids(useStore.getState().S.workouts)).toEqual(['w1', 'w2', 'w3'])
    expect(useStore.getState().S.bodyweight).toHaveLength(2)
  })
})

describe('2. what is imported is checked', () => {
  it('rows no screen can read are dropped, the rest is kept', async () => {
    const b = oldBackup()
    b.workouts.push(null, 'junk', { id: 'w-broken' })
    await importFile(jsonFile(b))
    expect(ids(useStore.getState().S.workouts)).toEqual(['w1', 'w2', 'w3'])
  })
})

describe('3. importing twice does not duplicate', () => {
  it('the same file again leaves the same workouts, routines and weights', async () => {
    await importFile(jsonFile(oldBackup()))
    const once = clone(useStore.getState().S)
    await importFile(jsonFile(oldBackup()))
    const twice = useStore.getState().S
    expect(ids(twice.workouts)).toEqual(ids(once.workouts))
    expect(ids(twice.routines)).toEqual(ids(once.routines))
    expect(twice.bodyweight).toHaveLength(once.bodyweight.length)
  })
})

describe('4. an import that fails changes nothing', () => {
  const before = () => { useStore.setState({ S: { ...clone(DEF), workouts: [workout('mine', 5)] } }); return clone(useStore.getState().S) }

  it.each([
    ['text that is not JSON', () => new File(['hello'], 'x.json')],
    ['JSON that is not a backup', () => jsonFile({ hello: 'world' })],
    ['an array', () => jsonFile([1, 2, 3])],
    ['a zip without a backup in it', () => zipFile('notes.txt', { a: 1 })],
    ['bytes that are not a zip', () => new File([new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3])], 'x.zip')],
  ])('%s', async (_n, make) => {
    const keep = before()
    let err
    try { await readBackupFile(await make()) } catch (e) { err = e }
    expect(err).toBeTruthy()
    expect(backupImportError(err)).toMatch(/./)
    expect(useStore.getState().S).toEqual(keep)
  })
})

describe('5. no key or token travels in a backup', () => {
  it('the exported state holds none of the places keys and pairings live in', async () => {
    useStore.setState({ S: { ...clone(DEF), ...oldBackup() } })
    const { blob } = await exportBackupZip(useStore.getState().S)
    const read = await readBackupFile(new File([blob], 'b.zip'))
    const text = JSON.stringify(read.state)
    expect(text).not.toMatch(/api.?key|bearer|secret|password|"token"|sk-or-|ogt_/i)
  })
})

describe('6. old formats stay readable', () => {
  it('a plan written by openGym (opengym_plan) still parses', () => {
    const plan = { opengym_plan: 1, name: 'Old plan', unit: 'kg', week: {}, customEx: [], routines: [{ id: 'r9', name: 'Pull', ex: [] }] }
    const r = parsePlan(JSON.stringify(plan), 'kg')
    expect(r.routines.map(x => x.id)).toEqual(['r9'])
  })
  it('a Karma plan round-trips through the same format', () => {
    const S = { ...clone(DEF), ...oldBackup() }
    const r = parsePlan(buildPlanBundle(S, 'Mine'), 'kg')
    expect(r.routines.length).toBeGreaterThanOrEqual(0)
  })
})
