// Simulated "no internet" for the offline run (npm run test:offline): every network entry point
// the app could use fails the way a phone in airplane mode fails, and navigator.onLine is false.
// A test that mocks fetch itself still does, because it replaces this stub. What this proves is
// that the local logic (workouts, food, measurements, goals, plans, backups) never needs a
// network to work; it does not prove anything about a real device.
import { beforeEach, afterEach } from 'vitest'

const down = () => Promise.reject(new TypeError('Failed to fetch (offline test)'))
let saved = {}

beforeEach(() => {
  saved = { fetch: globalThis.fetch, xhr: globalThis.XMLHttpRequest, ws: globalThis.WebSocket }
  globalThis.fetch = down
  globalThis.XMLHttpRequest = class { open() { throw new TypeError('network down (offline test)') } }
  globalThis.WebSocket = class { constructor() { throw new TypeError('network down (offline test)') } }
  try { Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true }) } catch { /* read-only here */ }
})
afterEach(() => {
  globalThis.fetch = saved.fetch
  globalThis.XMLHttpRequest = saved.xhr
  globalThis.WebSocket = saved.ws
})
