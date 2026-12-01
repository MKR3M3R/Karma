// Shopping lists: lists you keep, edit and tick off, made by hand, imported (lib/shopping-import.js)
// or generated from meal plans. A list is its own thing: once made from a plan it no longer follows
// the plan, so changing either never rewrites the other.
//
// Stored like the rest of Karma's modules: one stamped entry per record (lib/sync-merge.js
// STAMPED_MAPS, mirrored in api/sync-stamps.js), so ticking an item on the phone in the shop and
// adding one on the laptop both survive, and a removal is a stamped empty entry. Tokens never
// reach these keys (api/tokens.js offers no nutrition or shopping category).
//
//   S.shoppingLists = { '<id>': { name, people?, days?, from?: [plan names], note?, sigs?: [..], _ts }, … }
//   S.shoppingItems = { '<id>': { list, name, n?, unit?, foodId?, bought, note?, ord, _ts }, … }
//
// UNITS. An amount is a number and the unit as written. Grams and kilograms are one family (mass),
// millilitres and litres another (volume), and every other unit ("un", "colher de sopa", "pacote")
// is its own family, kept apart. Mass and volume are never converted into each other and a
// household measure is never turned into either: that needs the food's density or the person's own
// spoon. So "rice 500 g" and "rice 4 colheres de sopa" stay two lines, and two lines are only
// added up when they are the same food in the same family.
import { fold, readUnit } from './food-lines.js'

export const MAX_LISTS = 60
export const MAX_ITEMS_PER_LIST = 300
export const MAX_PEOPLE = 20
export const MAX_DAYS = 31
const MAX_NAME = 80
const MAX_NOTE = 200

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const r2 = n => Math.round(n * 100) / 100

/* ------------------------------------------------------------- units ---- */

/** The unit family of a written unit: 'mass', 'volume', or 'u:<unit>' for any other (empty: 'none'). */
export function familyOf(unit) {
  const u = text(unit, 30)
  if (!u) return 'none'
  const known = readUnit(u)
  if (known && known.kind === 'g') return 'mass'
  if (known && known.kind === 'ml') return 'volume'
  return 'u:' + (known ? known.unit : fold(u))
}

/** { n, unit } with kilograms and litres brought to g and ml, or as given for any other unit. */
export function canonicalQty(n, unit) {
  const u = text(unit, 30)
  const known = u ? readUnit(u) : null
  const num = Number(n)
  if (!Number.isFinite(num) || num <= 0) return { n: null, unit: known ? known.unit : u }
  if (known && (known.kind === 'g' || known.kind === 'ml')) {
    const f = fold(u)
    const factor = /^(?:kg|kgs|kilos?|quilos?|quilogramas?|kilograms?|l|lt|lts|litros?|liters?|litres?)$/.test(f) ? 1000 : /^(?:oz|ounces?|oncas?)$/.test(f) ? 28.3495 : /^(?:lb|lbs|pounds?|libras?)$/.test(f) ? 453.592 : 1
    return { n: r2(num * factor), unit: known.unit }
  }
  return { n: r2(num), unit: known ? known.unit : u }
}

/** "1.5 kg", "500 g", "2 l", "3 un": mass and volume show in the bigger unit from 1000 up. */
export function formatQty(item) {
  if (item.n == null) return item.unit || ''
  const { n, unit } = canonicalQty(item.n, item.unit)
  if (n == null) return item.unit || ''
  if (unit === 'g' && n >= 1000) return r2(n / 1000) + ' kg'
  if (unit === 'ml' && n >= 1000) return r2(n / 1000) + ' l'
  return n + (unit ? ' ' + unit : '')
}

/* ---------------------------------------------------------- records ---- */

/** A shopping item read back, or null (it needs a list and a name). */
export function readShopItem(raw) {
  if (!isMap(raw)) return null
  const list = text(raw.list, 60), name = text(raw.name, MAX_NAME)
  if (!list || !name) return null
  const out = { list, name, bought: raw.bought === true }
  const q = canonicalQty(raw.n, raw.unit)
  if (q.n != null) out.n = Math.min(q.n, 1e7)
  if (q.unit) out.unit = q.unit
  if (typeof raw.foodId === 'string' && raw.foodId.length <= 60) out.foodId = raw.foodId
  const note = text(raw.note, MAX_NOTE)
  if (note) out.note = note
  const ord = Number(raw.ord)
  out.ord = Number.isFinite(ord) ? ord : 0
  return out
}

/** A list read back: { name, people?, days?, from?, note?, sigs? } or null. */
export function readList(raw) {
  if (!isMap(raw)) return null
  const name = text(raw.name, MAX_NAME)
  if (!name) return null
  const out = { name }
  const people = Math.round(Number(raw.people)), days = Math.round(Number(raw.days))
  if (people >= 1 && people <= MAX_PEOPLE) out.people = people
  if (days >= 1 && days <= MAX_DAYS) out.days = days
  const from = (Array.isArray(raw.from) ? raw.from : []).map(x => text(x, MAX_NAME)).filter(Boolean).slice(0, 10)
  if (from.length) out.from = from
  const note = text(raw.note, MAX_NOTE)
  if (note) out.note = note
  const sigs = (Array.isArray(raw.sigs) ? raw.sigs : []).map(x => text(x, 40)).filter(Boolean).slice(-10)
  if (sigs.length) out.sigs = sigs
  return out
}

/** Every list, A to Z, as { id, ...list, total, bought, pending }. */
export function listsOf(S) {
  const lists = isMap(S?.shoppingLists) ? S.shoppingLists : {}
  const counts = new Map()
  for (const e of Object.values(isMap(S?.shoppingItems) ? S.shoppingItems : {})) {
    const it = readShopItem(e)
    if (!it) continue
    const c = counts.get(it.list) || { total: 0, bought: 0 }
    c.total++
    if (it.bought) c.bought++
    counts.set(it.list, c)
  }
  const out = []
  for (const [id, e] of Object.entries(lists)) {
    const l = readList(e)
    if (!l) continue
    const c = counts.get(id) || { total: 0, bought: 0 }
    out.push({ id, ...l, total: c.total, bought: c.bought, pending: c.total - c.bought, _ts: Number(e._ts) || 0 })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** The items of list `id`: pending first, then bought, each in the order they were added, as { id, ...item }. */
export function itemsOf(S, id) {
  const out = []
  for (const [k, e] of Object.entries(isMap(S?.shoppingItems) ? S.shoppingItems : {})) {
    const it = readShopItem(e)
    if (it && it.list === id) out.push({ id: k, ...it, _ts: Number(e._ts) || 0 })
  }
  return out.sort((a, b) => (a.bought === b.bought ? a.ord - b.ord || a.name.localeCompare(b.name) : a.bought ? 1 : -1))
}

/** The map with record `id` set (or cleared with null), stamped `now`. */
export function withList(map, id, list, now = Date.now()) {
  const clean = list ? readList(list) : null
  return { ...(isMap(map) ? map : {}), [id]: clean ? { ...clean, _ts: now } : { _ts: now } }
}
export function withShopItem(map, id, item, now = Date.now()) {
  const clean = item ? readShopItem(item) : null
  return { ...(isMap(map) ? map : {}), [id]: clean ? { ...clean, _ts: now } : { _ts: now } }
}

/** A list and all its items removed, as the two maps to store (every record a stamped empty entry). */
export function withoutList(S, id, now = Date.now()) {
  const items = { ...(isMap(S?.shoppingItems) ? S.shoppingItems : {}) }
  for (const [k, e] of Object.entries(items)) if (isMap(e) && e.list === id) items[k] = { _ts: now }
  return { shoppingLists: withList(S?.shoppingLists, id, null, now), shoppingItems: items }
}

/** The next position for a new item of list `id`. */
export const nextOrd = (S, id) => itemsOf(S, id).reduce((m, i) => Math.max(m, i.ord), 0) + 1

/* ---------------------------------------------------------- grouping ---- */

const WORDS_OUT = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'the', 'of', 'and'])
const stem = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)
/** A name as compared for grouping: accents, case, little words and a plural "s" ignored, words in order. */
export const nameKey = name => fold(name).split(/[^a-z0-9]+/).filter(w => w && !WORDS_OUT.has(w)).map(stem).join(' ')

/** What makes two items the same line: the same food (by id, else by name) in the same unit family, and the same bought state. */
export const keyOf = it => (it.foodId ? 'f:' + it.foodId : 'n:' + nameKey(it.name)) + '|' + familyOf(it.unit) + '|' + (it.n == null ? 'x' : 'q') + '|' + (it.bought ? 1 : 0)

/**
 * Items added up where they are the same food in the same family. Pure: returns
 * { items, merged } with the first of each group kept (its id, name and place) and `merged` the
 * ids that folded into another. Mass adds in g, volume in ml, other units by their own name;
 * items with no amount are only joined with each other; ticked and unticked never join.
 */
export function groupItems(items) {
  const keep = new Map()
  const merged = []
  const out = []
  for (const it of items) {
    const k = keyOf(it)
    const at = keep.get(k)
    if (at == null) { keep.set(k, out.length); out.push({ ...it, ...(it.n != null ? canonicalQty(it.n, it.unit) : {}) }); continue }
    const into = out[at]
    if (it.n != null) into.n = r2((into.n || 0) + canonicalQty(it.n, it.unit).n)
    if (it.note && !(into.note || '').includes(it.note)) into.note = text((into.note ? into.note + '; ' : '') + it.note, MAX_NOTE)
    if (it.id != null) merged.push(it.id)
  }
  return { items: out, merged }
}

/* -------------------------------------------------------- from plans ---- */

/**
 * The shopping items for `days` days of these plans for `people` people. A plan is one person's
 * day: its amounts are multiplied by days and by people (nothing else is assumed). Counted foods
 * give g or ml, foods kept as written give their own unit, and everything is grouped.
 * Returns [{ name, n?, unit?, foodId?, note? }], A to Z.
 */
export function itemsFromPlans(plans, { days = 1, people = 1 } = {}) {
  const d = Math.max(1, Math.min(MAX_DAYS, Math.round(Number(days)) || 1))
  const p = Math.max(1, Math.min(MAX_PEOPLE, Math.round(Number(people)) || 1))
  const raw = []
  for (const plan of plans) for (const m of plan.meals) {
    for (const i of m.items) raw.push({ name: i.name, n: i.amt * d * p, unit: i.base, ...(i.foodId ? { foodId: i.foodId } : {}) })
    for (const l of m.loose || []) raw.push({ name: l.name, ...(l.n ? { n: l.n * d * p } : {}), ...(l.unit ? { unit: l.unit } : {}) })
  }
  return groupItems(raw.map(readShopItemLoose)).items.map(({ list, bought, ord, ...rest }) => rest).sort((a, b) => a.name.localeCompare(b.name))
}
// readShopItem needs a list and the bought flag; for grouping before a list exists, fill them in.
const readShopItemLoose = x => readShopItem({ ...x, list: 'x', bought: false }) || { name: x.name, list: 'x', bought: false, ord: 0 }

/** The records to store for a new list built from plans: { id, list, items: [{ id, ...item }] } with ids from `makeId`. */
export function listFromPlans(S, plans, { name, days = 1, people = 1, makeId, now = Date.now() }) {
  const id = makeId()
  const items = itemsFromPlans(plans, { days, people }).map((it, i) => ({ id: makeId(), ...it, list: id, bought: false, ord: i + 1 }))
  const list = { name, days, people, from: plans.map(x => x.name), _ts: now }
  return { id, list, items }
}

/** Text to copy or share: "- [ ] name: amount", ticked items as "[x]" (the importer reads that back). */
export const listText = items => items.map(i => `- [${i.bought ? 'x' : ' '}] ${i.name}${formatQty(i) ? ': ' + formatQty(i) : ''}${i.note ? ' (' + i.note + ')' : ''}`).join('\n')

/** Everything shopping as one document. */
export function exportShopping(S) {
  const strip = ({ _ts, ...rest }) => rest
  return {
    lists: listsOf(S).map(l => ({ id: l.id, ...strip((({ total, bought, pending, ...x }) => x)(l)), items: itemsOf(S, l.id).map(({ id, list, ...x }) => strip(x)) })),
  }
}
