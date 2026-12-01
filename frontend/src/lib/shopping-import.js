// Importing a shopping list: a file or pasted text in, a DRAFT of items out for review, then items
// of a Shopping list (lib/shopping.js). The formats are the meal-plan importer's (lib/import-source.js:
// text, CSV, spreadsheet, Word, PDF with text, JSON), with what a list adds:
//   - "[x] milk 1 l" / "[ ] rice 2 kg" / "☑" marks: an item already ticked comes in ticked
//   - a "Comprado" / "Bought" / "Done" column in a table
//   - "Dairy:" lines start a section (kept as a note on the item, not as an item)
//   - our own export (lib/shopping.js exportShopping) and plain { items: [{ name, n, unit }] } JSON
// Items are related to the food catalogue only when the words agree (lib/food-match.js), repeated
// items are added up where it is safe (same food, same unit family: lib/shopping.js groupItems),
// and importing the same content into the same list twice is recognised and refused.
import { readFoodLine, readListText, fold } from './food-lines.js'
import { matchFood } from './food-match.js'
import { readSource, ImportError } from './import-source.js'
import { columnsOf, foodFromCells, truthy } from './nutrition-import.js'
import { groupItems, canonicalQty, itemsOf, keyOf, readShopItem, nameKey } from './shopping.js'

export { ImportError }

let seq = 0
const lineId = () => 's' + (++seq)
const arr = v => (Array.isArray(v) ? v : [])
const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v))

const lineFrom = (f, extra = {}) => ({
  id: lineId(), raw: f.raw, name: f.name, note: f.note || '', n: f.n ?? null, unit: f.unit || null, kind: f.kind || null,
  checked: f.checked === true, section: f.section || '', uncertain: [...(f.uncertain || [])], match: { level: 'none', candidates: [] }, ...extra,
})

/** A draft from text lines. */
export function shoppingDraftFromText(text, { file = '', kind = 'text' } = {}) {
  const items = readListText(text)
  if (!items.length) throw new ImportError('nothing-found')
  return { source: { file, kind }, lines: items.map(f => lineFrom(f)) }
}

function fromRows(rows, file, kind) {
  const at = rows.slice(0, 8).findIndex(r => columnsOf(r))
  if (at < 0) return null
  const cols = columnsOf(rows[at])
  const cell = (r, k) => (cols[k] != null ? String(r[cols[k]] ?? '').trim() : '')
  const lines = []
  for (const r of rows.slice(at + 1)) {
    const f = foodFromCells(cell(r, 'food'), cell(r, 'qty'), cell(r, 'unit'))
    if (!f) continue
    f.raw = r.map(c => String(c ?? '').trim()).filter(Boolean).join(' | ').slice(0, 200)
    if (cell(r, 'note')) f.note = [f.note, cell(r, 'note')].filter(Boolean).join('; ').slice(0, 200)
    if (cell(r, 'meal')) f.section = cell(r, 'meal')
    lines.push(lineFrom(f, { checked: cell(r, 'done') ? truthy(cell(r, 'done')) : false }))
  }
  return lines.length ? { source: { file, kind }, lines } : null
}

function fromJSON(data, file) {
  const docs = []
  if (Array.isArray(data)) docs.push({ items: data })
  else if (data && typeof data === 'object') { if (Array.isArray(data.lists)) docs.push(...data.lists); else docs.push(data) }
  const lines = []
  for (const d of docs) for (const it of arr(d?.items)) {
    if (typeof it === 'string') { const f = readFoodLine(it); if (f && f.name) lines.push(lineFrom(f, { checked: f.checked === true })); continue }
    if (!it || typeof it !== 'object') continue
    const f = foodFromCells(str(it.name || it.product || it.produto || it.item), it.n ?? it.quantity ?? it.quantidade ?? it.amount ?? '', str(it.unit || it.unidade))
    if (!f) continue
    if (it.note || it.obs) f.note = [f.note, str(it.note || it.obs)].filter(Boolean).join('; ').slice(0, 200)
    lines.push(lineFrom(f, { checked: it.bought === true || truthy(it.bought) }))
  }
  return lines.length ? { source: { file, kind: 'json' }, lines } : null
}

/** A file read into a draft of items. Throws ImportError (codes as in lib/import-source.js, plus 'nothing-found'). */
export async function readShoppingBytes(bytes, name) {
  const src = await readSource(bytes, name)
  let d = null
  if (src.kind === 'json') d = fromJSON(src.json, name)
  else {
    for (const g of src.grids) { d = fromRows(g, name, src.kind); if (d) break }
    if (!d && src.lines.length) { try { d = shoppingDraftFromText(src.lines.join('\n'), { file: name, kind: src.kind }) } catch (e) { if (!(e instanceof ImportError)) throw e } }
  }
  if (!d) throw new ImportError('nothing-found')
  return d
}

/** Attach each line's catalogue food where the words agree (a sure match only; the rest are offered). */
export function matchShoppingDraft(S, draft, lang = 'pt') {
  for (const l of draft.lines) {
    if (l.foodId || l.match.level === 'user') continue
    const m = matchFood(S, l.name, lang)
    l.match = { level: m.level, candidates: m.candidates.map(f => f.id) }
    if (m.food) l.foodId = m.food.id
  }
  return draft
}

/** A short stable id of the draft's content, so the same file imported into the same list twice is seen. */
export function draftSig(draft) {
  const s = draft.lines.filter(l => !l.skip).map(l => nameKey(l.name) + ':' + (l.n ?? '') + ':' + fold(l.unit || '')).sort().join('\n')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return 'ls' + h.toString(16).padStart(8, '0')
}

/**
 * The reviewed draft as items: [{ name, n?, unit?, foodId?, note?, bought }], grouped. Lines marked
 * `skip` are left out. Items of the same food in the same unit family are added up, a ticked item is
 * never joined with an unticked one, and nothing is converted across mass, volume or household measures.
 */
export function draftToItems(draft) {
  const raw = draft.lines.filter(l => !l.skip && l.name).map(l => {
    const q = l.n != null ? canonicalQty(l.n, l.unit) : { n: null, unit: l.unit || '' }
    return { name: l.name, ...(q.n != null ? { n: q.n } : {}), ...(q.unit ? { unit: q.unit } : {}), ...(l.foodId ? { foodId: l.foodId } : {}),
      note: [l.section, l.note].filter(Boolean).join('; ').slice(0, 200), bought: l.checked === true }
  })
  return groupItems(raw).items.map(({ note, ...rest }) => ({ ...rest, ...(note ? { note } : {}) }))
}

/**
 * Items to put into an existing list: { adds, updates, duplicate }. A pending item of the same food
 * in the same unit family gets the amounts added; the rest are added as new lines. The same content
 * imported before (`sig` already in the list's `sigs`) is a duplicate and nothing changes.
 */
export function mergeIntoList(S, listId, incoming, sig) {
  const list = S?.shoppingLists?.[listId]
  if (sig && Array.isArray(list?.sigs) && list.sigs.includes(sig)) return { adds: [], updates: [], duplicate: true }
  const have = itemsOf(S, listId).filter(i => !i.bought)
  const byKey = new Map(have.map(i => [keyOf(i), i]))
  const adds = [], updates = []
  for (const it of incoming) {
    if (it.bought) { adds.push(it); continue }
    const hit = byKey.get(keyOf({ ...it, bought: false }))
    if (hit && it.n != null && hit.n != null) {
      const cur = updates.find(u => u.id === hit.id)
      const base = cur ? cur.item.n : canonicalQty(hit.n, hit.unit).n
      const next = { ...(cur ? cur.item : hit), n: Math.round((base + canonicalQty(it.n, it.unit).n) * 100) / 100 }
      if (cur) cur.item = next; else updates.push({ id: hit.id, item: next })
    } else if (hit && it.n == null && hit.n == null) { /* the same line again, nothing to add up */ }
    else adds.push(it)
  }
  return { adds, updates, duplicate: false }
}

export { readShopItem }
