// The second data channel to the Wear OS watch (/opengym/extras): what the watch shows besides the
// running workout, kept out of the snapshot so that stays small (watch-sync.js, 48 KB). Each area
// is a section of one JSON, built here from the phone's own state with the phone's own rules (no
// second copy of them), and the watch asks for changes with small events through the same outbox as
// its sets (applyEvents). Sections arrive one area at a time; a watch that does not know a section
// ignores it, and a phone that does not send one leaves it empty on the watch.
import { ACCENTS, ACCENT_INK } from './format.js'
import { LANGS } from './i18n-core.js'
import { readWatchPrefs, SHOW_DEFAULTS } from './watch-settings.js'

export const EXTRAS_V = 1
/** The Data Layer takes 100 KB an item; the cap leaves room for the headers. */
export const EXTRAS_MAX = 60_000

const SHOW_KEYS = Object.keys(SHOW_DEFAULTS).filter(k => k !== 'rest')

/** The settings section: the watch's own switches, the accent and the language, and what each can be. */
export function settingsSection (S, prefs = readWatchPrefs()) {
  return {
    haptics: prefs.restHaptics,
    crown: prefs.crown,
    show: { ...prefs.show },
    accent: typeof S?.accent === 'string' ? S.accent : 'lime',
    accents: Object.keys(ACCENTS).map(id => ({ id, hex: ACCENTS[id], ink: ACCENT_INK[id] || '#000000' })),
    lang: typeof S?.lang === 'string' ? S.lang : 'en',
    langs: Object.keys(LANGS).map(id => [id, LANGS[id]]),
  }
}

/** Every section the phone has for the watch. `now` is the phone's clock, for the watch's ages. */
export function buildExtras (S, now = Date.now(), prefs = readWatchPrefs()) {
  return { v: EXTRAS_V, now, settings: settingsSection(S, prefs) }
}

/** The JSON that goes, under the cap: the sections that do not fit go whole, the last added first. */
export function fitExtras (x) {
  let json = JSON.stringify(x)
  if (json.length <= EXTRAS_MAX) return json
  const keys = Object.keys(x).filter(k => k !== 'v' && k !== 'now' && k !== 'settings').reverse()
  const o = { ...x }
  for (const k of keys) {
    delete o[k]
    json = JSON.stringify(o)
    if (json.length <= EXTRAS_MAX) break
  }
  return json
}

/**
 * A `setting` event from the watch as the change it means, or null for anything the phone does not
 * offer: { prefs } for this phone's watch choices (watch-settings.js), { profile } for the app's own
 * accent and language. Values are checked here, so a bad event changes nothing.
 */
export function settingChange (ev) {
  const key = ev?.key
  const v = ev?.value
  if (key === 'haptics' && typeof v === 'boolean') return { prefs: { restHaptics: v } }
  if (key === 'crown' && (v === 'reps' || v === 'weight')) return { prefs: { crown: v } }
  if (typeof key === 'string' && key.startsWith('show.')) {
    const k = key.slice(5)
    if (SHOW_KEYS.includes(k) && typeof v === 'boolean') return { prefs: { show: { [k]: v } } }
    if (k === 'rest' && (v === 'ring' || v === 'plain')) return { prefs: { show: { rest: v } } }
    return null
  }
  if (key === 'accent' && typeof v === 'string' && Object.prototype.hasOwnProperty.call(ACCENTS, v)) return { profile: { accent: v } }
  if (key === 'lang' && typeof v === 'string' && Object.prototype.hasOwnProperty.call(LANGS, v)) return { profile: { lang: v, langAuto: false } }
  return null
}
