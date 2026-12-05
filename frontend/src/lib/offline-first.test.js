// @vitest-environment happy-dom
// Karma works without a server, a domain or the internet. These tests run the real local modules
// with every network entry point failing, and check the pieces that used to point at opengym.ch.
import { describe, it, expect, vi } from 'vitest'
import { lookupFoods } from './food-lookup.js'
import { withFood, foodsOf, searchFoods, withMeal, mealsOf, readFood } from './nutrition.js'
import { buildPlanBundle, parsePlan, mergePlan } from './plan-share.js'
import { communityEntries, allEntries, indexUrl } from './routine-library.js'
import { phoneSession } from './openrouter-signin.js'
import { tagUrl, parseTagUrl } from './nfc-tags.js'
import { routineLink, routinePayloadFromUrl } from './routine-link.js'
import { normalizeMeasurementEntry, MEASUREMENT_KEYS } from './measurements.js'

const DAY = '2026-12-05'

describe('without any network', () => {
  it('a failing food search resolves with a status, never throws, and the person can still log a food by hand', async () => {
    const down = () => Promise.reject(new TypeError('Failed to fetch'))
    const r = await lookupFoods('banana', { offline: () => false, mobile: () => false, server: down })
    expect(r.status).toBe('unreachable')
    expect(r.foods).toEqual([])
    const r2 = await lookupFoods('banana', { offline: () => false, mobile: () => true, paired: () => false, direct: down })
    expect(r2.status).toBe('unreachable')

    let S = { nutritionFoods: {}, nutritionMeals: {} }
    S.nutritionFoods = withFood(S.nutritionFoods, 'f1', { name: 'Arroz da casa', base: 'g', kcal: 130, p: 2.5, c: 28, f: 0.3 })
    expect(readFood({ name: 'x', kcal: 1, p: 0, c: 0, f: 0 })).not.toBeNull()
    expect(foodsOf(S).map(f => f.name)).toContain('Arroz da casa')
    expect(searchFoods(S, 'arroz').some(f => f.name === 'Arroz da casa')).toBe(true)
  })

  it('a meal is logged and edited locally', () => {
    let map = {}
    map = withMeal(map, 'm1', { d: DAY, slot: 'lunch', items: [{ name: 'Arroz', amt: 150, base: 'g', per: { kcal: 130, p: 2.5, c: 28, f: 0.3 } }] })
    expect(mealsOf({ nutritionMeals: map })).toHaveLength(1)
    map = withMeal(map, 'm1', { d: DAY, slot: 'dinner', items: [{ name: 'Arroz', amt: 100, base: 'g', per: { kcal: 130, p: 2.5, c: 28, f: 0.3 } }] })
    expect(mealsOf({ nutritionMeals: map })[0].slot).toBe('dinner')
  })

  it('a plan exports to a file and imports back', () => {
    const S = { unit: 'kg', week: {}, customEx: [], routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }] }] }
    const file = JSON.stringify(buildPlanBundle(S, 'Push'))
    const target = { unit: 'kg', routines: [], customEx: [], week: {} }
    mergePlan(target, parsePlan(JSON.parse(file)))
    expect(target.routines[0].ex[0]).toMatchObject({ id: '0025', sets: 3, reps: 8 })
  })

  it('a measurement entry is accepted locally', () => {
    const key = MEASUREMENT_KEYS[0]
    const e = normalizeMeasurementEntry({ d: DAY, [key]: 80 })
    expect(e.d).toBe(DAY)
    expect(e[key]).toBe(80)
  })
})

describe('nothing reaches opengym.ch any more', () => {
  it('the routines library has no default address: no request, and the built-in plans are still there', async () => {
    const spy = vi.fn(async () => { throw new Error('must not be called') })
    expect(indexUrl({ coach: {} })).toBeNull()
    expect(await communityEntries({ url: indexUrl({ coach: {} }), fetchImpl: spy })).toEqual([])
    expect((await allEntries({ url: null, fetchImpl: spy })).length).toBeGreaterThan(0)
    expect(spy).not.toHaveBeenCalled()
  })

  it('the OpenRouter phone sign-in shows a code instead of coming back through a page of ours', async () => {
    const s = await phoneSession({ fetch: async () => { throw new Error('no') } })
    expect(new URL(s.headlessUrl).hostname).toBe('openrouter.ai')
    expect(new URL(s.headlessUrl).searchParams.get('callback_url')).toBeNull()
    expect(s.headlessUrl).not.toMatch(/opengym/i)
  })

  it('stickers and shared routines are written without a web host, and old ones are still read', async () => {
    for (const tag of [{ kind: 'checkin', start: true }, { kind: 'exercise', id: '0025' }]) {
      const u = tagUrl(tag)
      expect(u.startsWith('opengym://')).toBe(true)
      expect(parseTagUrl(u)).not.toBeNull()
    }
    expect(parseTagUrl('https://opengym.ch/nfc?do=start')).toEqual({ kind: 'checkin', start: true, card: null })
    const S = { unit: 'kg', week: {}, customEx: [], routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8 }] }] }
    const link = await routineLink(S, S.routines[0], {})
    expect(link.url.startsWith('opengym://r#')).toBe(true)
    expect(routinePayloadFromUrl(link.url)).toBe(link.payload)
    expect(routinePayloadFromUrl('https://opengym.ch/r#' + link.payload)).toBe(link.payload)
  })
})
