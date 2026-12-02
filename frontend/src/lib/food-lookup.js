// Looking a food up in the public databases from the app, and saying honestly what came of it.
//
// Where the question goes:
//   web, or a phone paired with a Karma server   GET /api/nutrition/foods/search (api.js). The
//                                                  server asks Open Food Facts and, when it has a
//                                                  USDA_API_KEY, USDA FoodData Central; the key
//                                                  never leaves it.
//   a phone with no server (it never paired, or the pairing is gone)
//                                                the app asks Open Food Facts itself, natively
//                                                (CapacitorHttp, like the gym search), with the
//                                                same code the server runs (api/food-search.js).
//                                                Only the words typed go out, no key is needed
//                                                and none is in the app. USDA needs a server.
//   openGym Offline (no INTERNET permission)     nothing goes out; the answer says so.
// A paired phone whose server does not answer falls back to the direct route, so a server that is
// down does not take the search with it.
//
// The answer is never just a list. `status` tells a search that found nothing from one that could
// not ask:
//   ok          results, every source that was asked answered
//   partial     a source failed or was held back; the answer may be missing some foods
//   empty       every source answered and none had a match
//   failed      no source could be asked, or all of them failed
//   throttled   the shared request limit held the search back
//   unreachable the server did not answer and there was no other route
//   offline-build, short   not asked at all
import { api, remoteAuth } from './api.js'
import { MOBILE } from './mobile.js'
import { offlineBuild } from './build-caps.js'
import { nativeFetch } from './capacitor-fetch.js'
import { searchExternalFoods } from '../../../api/food-search.js'

export const MIN_QUERY = 2
const NAMES = { openFoodFacts: 'Open Food Facts', usda: 'USDA FoodData Central' }

/** What the sources said, as a status. `providers` is the server's per-source report. */
export function statusOf(foods, providers) {
  const asked = Object.values(providers || {}).filter(p => p && (p.state === 'ok' || p.state === 'error' || p.state === 'throttled' || p.state === 'budget'))
  const errors = asked.filter(p => p.state === 'error')
  const held = asked.filter(p => p.state === 'throttled' || p.state === 'budget')
  if (foods.length) return errors.length || held.length ? 'partial' : 'ok'
  if (!asked.length) return 'failed'
  if (asked.every(p => p.state === 'ok')) return 'empty'
  if (errors.length === 0 && held.length === asked.length) return 'throttled'
  if (asked.some(p => p.state === 'ok')) return 'partial'
  return 'failed'
}

/** A line per source that failed, for the one who needs to know why: "Open Food Facts: HTTP 503". */
export function detailsOf(providers) {
  return Object.entries(providers || {}).filter(([, p]) => p && p.state === 'error').map(([k, p]) =>
    `${NAMES[k] || k}: ${p.reason === 'http' ? 'HTTP ' + p.status : p.reason === 'timeout' ? 'no answer in time' : p.reason === 'parse' ? 'unreadable answer' : 'no connection'}`)
}

/** The sources that answered, by name. */
export const searchedOf = providers => Object.entries(providers || {}).filter(([, p]) => p && p.state === 'ok').map(([k]) => NAMES[k] || k)

// An older server answers without `providers`: only `available` and `partial` say anything.
function providersFrom(result) {
  if (result.providers && Object.keys(result.providers).length) return result.providers
  return { openFoodFacts: { state: result.partial ? 'error' : 'ok' } }
}

const errorInfo = e => ({ code: e?.code || (e?.status ? 'http' : 'network'), ...(e?.status ? { status: e.status } : {}) })

async function viaDevice(q, deps) {
  try {
    const result = await deps.direct(q)
    const providers = providersFrom(result)
    const foods = Array.isArray(result.foods) ? result.foods : []
    return { status: statusOf(foods, providers), foods, providers, via: 'device' }
  } catch (e) {
    return { status: 'unreachable', foods: [], providers: {}, via: 'device', error: errorInfo(e) }
  }
}

const defaults = {
  mobile: () => MOBILE,
  paired: () => !!remoteAuth(),
  offline: () => offlineBuild(),
  server: q => api('/api/nutrition/foods/search?q=' + encodeURIComponent(q)),
  direct: q => searchExternalFoods(q, { usdaKey: '', fetchImpl: (url, init) => nativeFetch(url, init), timeoutMs: 12000, throttleMs: 1000 }),   // one person on one phone: only a double tap is held back
}

/**
 * Looks `query` up. Always resolves; `{ status, foods, providers, via, error? }`, `via` being
 * 'server' or 'device'.
 */
export async function lookupFoods(query, overrides = {}) {
  const deps = { ...defaults, ...overrides }
  const q = String(query || '').trim()
  if (q.length < MIN_QUERY) return { status: 'short', foods: [], providers: {}, via: null }
  if (deps.offline()) return { status: 'offline-build', foods: [], providers: {}, via: null }
  const mobile = deps.mobile()
  let serverError = null
  if (!mobile || deps.paired()) {
    try {
      const result = await deps.server(q)
      const providers = providersFrom(result)
      const foods = Array.isArray(result.foods) ? result.foods : []
      return { status: statusOf(foods, providers), foods, providers, via: 'server' }
    } catch (e) { serverError = e }
    // A browser has no other way; a phone can still ask Open Food Facts itself.
    if (!mobile) return { status: 'unreachable', foods: [], providers: {}, via: 'server', error: errorInfo(serverError) }
  }
  const answer = await viaDevice(q, deps)
  return serverError && answer.status === 'unreachable' ? { ...answer, via: 'server', error: errorInfo(serverError) } : answer
}
