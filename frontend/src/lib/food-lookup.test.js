// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

// The phone's own route goes through the native fetch; stand in for it and for the build flags.
const native = vi.fn()
vi.mock('./capacitor-fetch.js', () => ({ nativeFetch: (...a) => native(...a), inAndroidApp: async () => false }))
vi.mock('./api.js', () => ({ api: vi.fn(), remoteAuth: () => null }))
vi.mock('./mobile.js', () => ({ MOBILE: false }))
vi.mock('./build-caps.js', () => ({ offlineBuild: () => false }))

const { lookupFoods, statusOf, detailsOf, searchedOf } = await import('./food-lookup.js')

const nutriments = { 'energy-kcal_100g': 130, proteins_100g: 2.7, carbohydrates_100g: 28, fat_100g: 0.3 }
const food = (id = 'off-1') => ({ id, src: 'external', source: 'Open Food Facts', name: 'Arroz', brand: '', base: 'g', kcal: 130, p: 2.7, c: 28, f: 0.3 })
const ok = { state: 'ok' }
const err = (status = 503) => ({ state: 'error', reason: 'http', status })
// The throttle and the cache of api/food-search.js are per process: each call gets its own minute.
let clock = 50_000_000_000_000
vi.spyOn(Date, 'now').mockImplementation(() => (clock += 60_000))
const base = { mobile: () => false, paired: () => false, offline: () => false }

describe('statusOf: nothing found is not the same as could not ask', () => {
  it('results with every source answering are ok, with one failing they are partial', () => {
    expect(statusOf([food()], { openFoodFacts: ok, usda: { state: 'not-configured' } })).toBe('ok')
    expect(statusOf([food()], { openFoodFacts: ok, usda: err(429) })).toBe('partial')
    expect(statusOf([food()], { openFoodFacts: { state: 'throttled' }, usda: ok })).toBe('partial')
  })
  it('no results: empty only when every source that was asked answered', () => {
    expect(statusOf([], { openFoodFacts: ok, usda: ok })).toBe('empty')
    expect(statusOf([], { openFoodFacts: ok, usda: { state: 'not-configured' } })).toBe('empty')
    expect(statusOf([], { openFoodFacts: err(503), usda: { state: 'not-configured' } })).toBe('failed')
    expect(statusOf([], { openFoodFacts: err(503), usda: err(500) })).toBe('failed')
    expect(statusOf([], { openFoodFacts: ok, usda: err(500) })).toBe('partial')
    expect(statusOf([], { openFoodFacts: { state: 'throttled' } })).toBe('throttled')
    expect(statusOf([], {})).toBe('failed')
  })
  it('says why in words, and names who answered', () => {
    expect(detailsOf({ openFoodFacts: err(503), usda: { state: 'error', reason: 'timeout' } })).toEqual(['Open Food Facts: HTTP 503', 'USDA FoodData Central: no answer in time'])
    expect(detailsOf({ openFoodFacts: { state: 'error', reason: 'network' } })).toEqual(['Open Food Facts: no connection'])
    expect(searchedOf({ openFoodFacts: ok, usda: err() })).toEqual(['Open Food Facts'])
  })
})

describe('where the question goes', () => {
  it('a too short question is not asked, and neither is anything in the build without a network', async () => {
    const server = vi.fn()
    expect((await lookupFoods('a', { ...base, server })).status).toBe('short')
    expect((await lookupFoods('arroz', { ...base, offline: () => true, server })).status).toBe('offline-build')
    expect(server).not.toHaveBeenCalled()
  })

  it('the web app asks its server, which reports per source', async () => {
    const server = vi.fn().mockResolvedValue({ foods: [food()], available: { usda: true, openFoodFacts: true }, providers: { openFoodFacts: ok, usda: ok } })
    const r = await lookupFoods('arroz', { ...base, server })
    expect(server).toHaveBeenCalledWith('arroz')
    expect(r).toMatchObject({ status: 'ok', via: 'server' })
    expect(r.foods).toHaveLength(1)
  })

  it('a server that cannot be reached is "unreachable", never an empty result, and a browser has no other route', async () => {
    const direct = vi.fn()
    const r = await lookupFoods('arroz', { ...base, server: async () => { throw Object.assign(new Error('x'), { code: 'timeout' }) }, direct })
    expect(r).toMatchObject({ status: 'unreachable', via: 'server', foods: [], error: { code: 'timeout' } })
    expect(direct).not.toHaveBeenCalled()
  })

  it('an older server without per-source reports still tells partial from complete', async () => {
    const old = body => lookupFoods('arroz', { ...base, server: async () => body })
    expect((await old({ foods: [], available: { usda: false, openFoodFacts: true }, partial: false })).status).toBe('empty')
    expect((await old({ foods: [], available: { usda: false, openFoodFacts: false }, partial: true })).status).toBe('failed')
    expect((await old({ foods: [food()], partial: true })).status).toBe('partial')
  })

  it('a phone with no server asks Open Food Facts itself, never the server, and sends no key', async () => {
    native.mockReset()
    native.mockResolvedValue({ ok: true, status: 200, json: async () => ({ hits: [{ code: '1', product_name: 'Arroz integral', brands: 'xx:Dia', nutriments }] }) })
    const server = vi.fn()
    const r = await lookupFoods('arroz integral', { mobile: () => true, paired: () => false, offline: () => false, server })
    expect(server).not.toHaveBeenCalled()
    expect(native).toHaveBeenCalledTimes(1)
    const [url, init] = native.mock.calls[0]
    expect(String(url)).toMatch(/^https:\/\/search\.openfoodfacts\.org\/search\?q=arroz\+integral/)
    expect(String(url) + JSON.stringify(init)).not.toMatch(/api_key|usda/i)
    expect(init.headers['User-Agent']).toMatch(/^Karma\//)
    expect(r).toMatchObject({ status: 'ok', via: 'device' })
    expect(r.foods[0]).toMatchObject({ name: 'Arroz integral', brand: 'Dia', kcal: 130, base: 'g' })
    expect(r.providers.usda).toEqual({ state: 'not-configured' })
  })

  it('a phone with no server whose lookup finds nothing says empty; one that cannot connect says so', async () => {
    native.mockReset()
    native.mockResolvedValue({ ok: true, status: 200, json: async () => ({ hits: [] }) })
    const dev = { mobile: () => true, paired: () => false, offline: () => false, server: vi.fn() }
    expect((await lookupFoods('zzzxqj', dev)).status).toBe('empty')
    native.mockReset()
    native.mockRejectedValue(new Error('Unable to resolve host'))
    const down = await lookupFoods('queijo minas', dev)
    expect(down.status).toBe('failed')   // the source was asked and could not be reached
    expect(detailsOf(down.providers)).toEqual(['Open Food Facts: no connection'])
  })

  it('a paired phone uses its server, and falls back to asking Open Food Facts when the server is down', async () => {
    native.mockReset()
    native.mockResolvedValue({ ok: true, status: 200, json: async () => ({ hits: [{ code: '9', product_name: 'Queijo minas', brands: [], nutriments }] }) })
    const paired = { mobile: () => true, paired: () => true, offline: () => false }
    const up = vi.fn().mockResolvedValue({ foods: [food()], providers: { openFoodFacts: ok } })
    expect((await lookupFoods('queijo', { ...paired, server: up })).via).toBe('server')
    expect(native).not.toHaveBeenCalled()
    const r = await lookupFoods('queijo minas', { ...paired, server: async () => { throw Object.assign(new Error('x'), { status: 502 }) } })
    expect(r).toMatchObject({ status: 'ok', via: 'device' })
    expect(native).toHaveBeenCalledTimes(1)
  })
})
