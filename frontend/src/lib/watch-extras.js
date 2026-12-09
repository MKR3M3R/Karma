// The second data channel to the Wear OS watch (/opengym/extras): what the watch shows besides the
// running workout, kept out of the snapshot so that stays small (watch-sync.js, 48 KB). Each area
// is a section of one JSON, built here from the phone's own state with the phone's own rules (no
// second copy of them), and the watch asks for changes with small events through the same outbox as
// its sets (applyEvents). Sections arrive one area at a time; a watch that does not know a section
// ignores it, and a phone that does not send one leaves it empty on the watch.
import { ACCENTS, ACCENT_INK } from './format.js'
import { LANGS } from './i18n-core.js'
import { readWatchPrefs, SHOW_DEFAULTS } from './watch-settings.js'
import { isoOf, todayISO } from './format.js'
import { DAY_NOTE_TAGS, DAY_NOTE_LABEL, readDayNote, dayNoteOf, canNoteDay, withDayNote } from './day-notes.js'
import { NOTE_MAX } from './history.js'
import { SLOTS, mealsOf, dayOf, profileOf, readItem, withMeal, waterOf, withWater, MAX_WATER_ML } from './nutrition.js'
import { nt } from './nutrition-ui.js'
import { mobilityRoutinesOf, mobilitySessionsOf, mobilityTotals, doseOf, routineMinutes, withMobilitySession, readMobilitySession } from './mobility.js'
import { mobilityExercise, mobilityText } from './mobility-library.js'
import { getLang } from './i18n-core.js'
import { goalsOf, goalProgress, rangeSummary, rangeFrom } from './goals.js'
import { gt } from './goals-ui.js'
import { exerciseNameText } from './format.js'
import { EXIDX } from './exercises.js'
import { t } from './i18n.js'
import {
  enabledMeasurementFields, latestMeasurement, lengthUnitOf, measurementUnit, toMeasurementDisplay, fromMeasurementDisplay,
  inMeasurementRange, normalizeMeasurementEntry, emptyMeasurement, zeroIsReading,
} from './measurements.js'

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

const MAX_WEIGHTS = 30
const MAX_FIELDS = 14

/**
 * The body section: the last weigh-ins, the weight goal, and the latest value of each measurement the
 * phone tracks (the blood pressure pair stays on the phone), in the phone's own units and words.
 */
export function bodySection (S) {
  const weights = (Array.isArray(S?.bodyweight) ? S.bodyweight : [])
    .filter(b => b?.d && Number(b.w) > 0)
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0))
    .slice(0, MAX_WEIGHTS)
    .map(b => ({ d: b.d, w: Math.round(Number(b.w) * 10) / 10 }))
  const len = lengthUnitOf(S)
  const fields = enabledMeasurementFields(S).filter(f => !f.pair).map(f => {
    const last = latestMeasurement(S, f.key)
    return {
      key: f.key, label: t(f.label), unit: measurementUnit(len, f),
      value: last ? toMeasurementDisplay(last.value, len, f) : null, d: last ? last.entry.d : null,
    }
  }).slice(0, MAX_FIELDS)
  return { unit: S?.unit === 'lb' ? 'lb' : 'kg', target: Number(S?.targetW) > 0 ? Number(S.targetW) : null, weights, fields }
}

/**
 * A measurement the watch logged ({ key, value, at }, the value in the unit it showed): written into that
 * day's check-in as the phone's own form writes it, the other fields of the day left alone. Only a field
 * the phone tracks, and a value in range. Returns whether the profile changed, so the same event twice
 * changes nothing.
 */
export function logWatchMeasure (S, ev) {
  if (!S || typeof ev?.key !== 'string') return false
  const field = enabledMeasurementFields(S).find(f => f.key === ev.key && !f.pair)
  const raw = Number(ev.value)
  const at = Number(ev.at)
  if (!field || !Number.isFinite(raw) || !(at > 0)) return false
  const len = lengthUnitOf(S)
  const shown = measurementUnit(len, field)
  const value = Math.round(raw * 10) / 10
  if (value < 0 || (value === 0 && !zeroIsReading(shown)) || value > 100000) return false
  if (shown === '%' && value > 100) return false
  const stored = field.key === 'bodyFat' || field.custom && shown === '%' ? value : fromMeasurementDisplay(value, len, field)
  if (stored == null) return false
  if (!field.custom && !inMeasurementRange(field.key, stored)) return false
  const d = isoOf(new Date(at))
  if (!Array.isArray(S.measurements)) S.measurements = []
  const i = S.measurements.findIndex(e => e.d === d)
  const base = i >= 0 ? normalizeMeasurementEntry(S.measurements[i], S.customMeasurements) : emptyMeasurement(d, S.customMeasurements)
  if (field.custom) {
    const item = base.other.find(o => o.id === field.key.slice(6))
    if (!item || item.value === stored) return false
    item.value = stored
  } else {
    if (base[field.key] === stored) return false
    base[field.key] = stored
  }
  base.t = at
  if (i >= 0) S.measurements[i] = base
  else { S.measurements.push(base); S.measurements.sort((a, b) => a.d.localeCompare(b.d) || a.t - b.t) }
  return true
}

const MAX_NOTES = 8

/**
 * The diary section: the quick picks for a day (in the phone's words), today's note, and the last notes on days
 * (the day notes the phone keeps, lib/day-notes.js: "Sick", "Travelling", a line of your own).
 */
export function journalSection (S, today = todayISO()) {
  const map = S?.dayNotes && typeof S.dayNotes === 'object' && !Array.isArray(S.dayNotes) ? S.dayNotes : {}
  const notes = Object.keys(map).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse()
    .map(d => ({ d, n: readDayNote(map[d]) })).filter(x => x.n).slice(0, MAX_NOTES)
    .map(({ d, n }) => ({ d, ...(n.tag ? { tag: n.tag } : {}), ...(n.text ? { text: n.text.slice(0, 120) } : {}) }))
  const now = dayNoteOf(S, today)
  return {
    today,
    tags: DAY_NOTE_TAGS.map(id => ({ id, label: t(DAY_NOTE_LABEL[id]) })),
    note: now ? { ...(now.tag ? { tag: now.tag } : {}), ...(now.text ? { text: now.text.slice(0, 120) } : {}) } : null,
    notes,
  }
}

/**
 * A day note from the watch ({ d, tag?, text? }; neither clears it): written as the phone's own sheet writes
 * it (withDayNote, stamped so the sync keeps the later one). Only today and the days before, a known quick pick,
 * text within the phone's limit. Returns whether the profile changed, so the same event twice changes nothing.
 */
export function setWatchDayNote (S, ev, now = Date.now()) {
  if (!S || !canNoteDay(ev?.d, todayISO())) return false
  const tag = ev.tag == null ? null : (DAY_NOTE_TAGS.includes(ev.tag) ? ev.tag : undefined)
  if (tag === undefined) return false
  const text = typeof ev.text === 'string' ? ev.text.trim().slice(0, NOTE_MAX) : ''
  const had = dayNoteOf(S, ev.d)
  const want = tag || text ? { tag, text } : null
  if ((had?.tag || null) === (want?.tag || null) && (had?.text || '') === (want?.text || '')) return false
  S.dayNotes = withDayNote(S.dayNotes, ev.d, want, now)
  return true
}

const MAX_RECENT = 8

/**
 * The food section (the Nutrition diary, lib/nutrition.js): today's totals beside the targets the person set,
 * water, each meal slot's calories, and the last distinct foods logged, so the watch can log one again with a tap.
 * The words come from the phone (lib/nutrition-ui.js), in its language.
 */
export function foodSection (S, today = todayISO()) {
  const day = dayOf(S, today)
  const prof = profileOf(S)
  const slots = SLOTS.map(slot => {
    const items = day.meals.filter(m => m.slot === slot).flatMap(m => m.items)
    return { slot, label: nt('slot_' + slot), kcal: items.reduce((n, i) => n + Math.round(i.per.kcal * i.amt / 100), 0), n: items.length }
  })
  const seen = new Set()
  const recent = []
  for (const m of mealsOf(S).slice().sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b._ts - a._ts))) {
    for (const it of m.items.slice().reverse()) {
      const k = it.name.toLowerCase() + '|' + it.base
      if (seen.has(k)) continue
      seen.add(k)
      recent.push({ name: it.name.slice(0, 40), base: it.base, amt: it.amt, per: it.per })
      if (recent.length >= MAX_RECENT) break
    }
    if (recent.length >= MAX_RECENT) break
  }
  return {
    today, totals: { kcal: day.totals.kcal, p: day.totals.p, c: day.totals.c, f: day.totals.f }, targets: Object.keys(prof).some(k => ['kcal', 'p', 'c', 'f', 'water'].includes(k))
      ? { kcal: prof.kcal ?? null, p: prof.p ?? null, c: prof.c ?? null, f: prof.f ?? null, water: prof.water ?? null } : null,
    water: day.water, slots, recent,
    labels: { kcal: nt('kcal'), p: nt('protein'), c: nt('carbs'), f: nt('fat'), water: nt('water'), ml: nt('ml'), today: nt('tabToday'), nothing: nt('nothingLogged') },
  }
}

/**
 * A meal from the watch: one item (a recent food again, or a quick add of calories and macros), in a slot, on
 * today or an earlier day. The id is the event's, so the same event twice is one meal. The phone's own reading
 * (readItem, readMeal) decides what is valid. Returns whether the profile changed.
 */
export function logWatchMeal (S, ev, now = Date.now()) {
  if (!S || typeof ev?.id !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(ev.d || '')) || ev.d > todayISO()) return false
  if (!SLOTS.includes(ev.slot)) return false
  const item = readItem(ev.item)
  if (!item) return false
  const id = 'wm-' + ev.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)
  const map = S.nutritionMeals && typeof S.nutritionMeals === 'object' && !Array.isArray(S.nutritionMeals) ? S.nutritionMeals : {}
  if (map[id]) return false
  S.nutritionMeals = withMeal(map, id, { d: ev.d, slot: ev.slot, items: [item] }, now)
  return true
}

/** The day's water from the watch, as the total it now is (so the same event twice is the same water). */
export function setWatchWater (S, ev, now = Date.now()) {
  const ml = Math.round(Number(ev?.ml))
  if (!S || !/^\d{4}-\d{2}-\d{2}$/.test(String(ev?.d || '')) || ev.d > todayISO() || !Number.isFinite(ml) || ml < 0 || ml > MAX_WATER_ML) return false
  if (waterOf(S, ev.d) === ml) return false
  S.nutritionWater = withWater(S.nutritionWater, ev.d, ml, now)
  return true
}

const MAX_ROUTINES = 8
const MAX_ROUTINE_ITEMS = 15

const addDaysISO = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

/**
 * The mobility section: the person's routines with each exercise's dose worked out as the phone works it out
 * (doseOf, routineMinutes) and its name in the phone's language, the week so far, and the last sessions. The
 * watch runs a routine step by step and logs it back as one session (logWatchMobility).
 */
export function mobilitySection (S, today = todayISO(), lang = getLang()) {
  const routines = mobilityRoutinesOf(S).slice(0, MAX_ROUTINES).map(r => ({
    id: r.id, name: r.name.slice(0, 40), min: routineMinutes(r.items),
    items: r.items.slice(0, MAX_ROUTINE_ITEMS).map(i => {
      const dose = doseOf(i)
      const ex = i.id ? mobilityExercise(i.id) : null
      return { ...(i.id ? { id: i.id } : {}), name: (ex ? mobilityText(ex, lang).name : i.name).slice(0, 40), ...(dose.sec ? { sec: dose.sec } : { reps: dose.reps }), sets: dose.sets, sides: dose.sides }
    }),
  }))
  const week = mobilityTotals(S, addDaysISO(today, -6), today)
  const recent = mobilitySessionsOf(S).slice(0, 5).map(x => ({ d: x.d, min: x.min, ...(x.routineName ? { name: x.routineName.slice(0, 40) } : {}) }))
  return { routines, week: { sessions: week.sessions, days: week.days, minutes: week.minutes }, recent }
}

/**
 * A mobility session the watch ran ({ d, min, routineId?, routineName?, items: [{ id | name, sec | reps, sets, done }] }),
 * saved as the phone's own session (withMobilitySession), once per event, today or earlier. The phone's reading
 * (readMobilitySession) decides what is valid: at least a minute, items it knows. Returns whether the profile changed.
 */
export function logWatchMobility (S, ev, now = Date.now()) {
  if (!S || typeof ev?.id !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(ev.d || '')) || ev.d > todayISO()) return false
  const session = readMobilitySession({ d: ev.d, min: ev.min, items: ev.items, routineId: ev.routineId, routineName: ev.routineName, effort: ev.effort })
  if (!session || !session.items.some(i => i.done)) return false
  const id = 'wmob-' + ev.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)
  const map = S.mobilitySessions && typeof S.mobilitySessions === 'object' && !Array.isArray(S.mobilitySessions) ? S.mobilitySessions : {}
  if (map[id]) return false
  S.mobilitySessions = withMobilitySession(map, id, session, now)
  return true
}

const MAX_GOALS = 8

/**
 * The progress section: the person's goals worked out by the phone (goalProgress: this week against the target, the last
 * eight weeks, or a lift's estimate against its target), and what the last 7, 30 and 90 days hold (rangeSummary). Goals
 * are set on the phone; the watch only shows them. The words are the phone's, in its language.
 */
export function progressSection (S, today = todayISO()) {
  const goals = goalsOf(S).slice(0, MAX_GOALS).map(g => {
    const p = goalProgress(S, g, today)
    const title = g.type === 'lift' ? (EXIDX[g.exId] ? exerciseNameText(EXIDX[g.exId]) : g.exId) : gt('type_' + g.type)
    return p.kind === 'lift'
      ? { id: g.id, title: String(title).slice(0, 40), kind: 'lift', pct: Math.round(p.pct), reached: !!p.reached, current: p.current, target: p.target, unit: p.unit }
      : { id: g.id, title: String(title).slice(0, 40), kind: 'week', pct: Math.round(p.pct), reached: !!p.reached, done: p.done, target: p.target, weeks: p.weeks.map(w => w.count) }
  })
  const ranges = ['7d', '30d', '90d'].map(r => {
    const x = rangeSummary(S, rangeFrom(r, today), today)
    return { r, workouts: x.workouts, mobility: x.mobilitySessions, minutes: x.mobilityMinutes, food: x.foodDays, weight: x.weight ? x.weight.change : null }
  })
  return {
    goals, ranges,
    labels: { workouts: gt('workouts'), mobility: gt('mobilitySessions'), minutes: gt('mobilityMinutes'), food: gt('foodDays'), weight: gt('weight'), reached: gt('reached') },
  }
}

/** Every section the phone has for the watch. `now` is the phone's clock, for the watch's ages. */
export function buildExtras (S, now = Date.now(), prefs = readWatchPrefs()) {
  return { v: EXTRAS_V, now, settings: settingsSection(S, prefs), body: bodySection(S), journal: journalSection(S), food: foodSection(S), mobility: mobilitySection(S), progress: progressSection(S) }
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
