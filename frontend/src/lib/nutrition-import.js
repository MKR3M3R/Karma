// Importing a meal plan: a file or pasted text in, a DRAFT out, which the person reviews and edits
// before anything is saved, and which then becomes ordinary plans in the Nutrition module
// (S.nutritionPlans, lib/nutrition.js), nothing new to learn and nothing that bypasses its checks.
//
// FORMATS (every one works offline; none needs a service):
//   .txt .md, pasted text   meal headings ("Almoço 12:30"), one food per line, "Obs:" notes, weekday headings
//   .csv .tsv               a header row with meal / time / food / quantity / unit / notes / day columns
//   .xlsx                   the same, one sheet or several (lib/office-read.js)
//   .docx                   paragraphs read as text, and a table with a header read as rows
//   .pdf                    PDFs that carry text (lib/pdf-text.js)
//   .json                   a Karma nutrition export (`karma_nutrition`), or a plain
//                           { name, meals: [{ name, time, items: [{ food, quantity, unit, note }] }] }
//   photos, scanned PDFs    there is no text in them for a program without an OCR engine to read, and
//                           shipping one would break the offline, dependency-light rule. The screen says
//                           so and points to the paste route: the phone's own text recognition (Live Text
//                           on iPhone, Google Lens on Android) copies the text out of a photo, offline.
//
// WHAT IS NEVER GUESSED
//   - A food is related to the catalogue only when the words agree (lib/food-match.js); weaker
//     matches are offered, never chosen.
//   - Grams and millilitres become figures only when the food's own base agrees (grams of a food
//     counted per 100 g, millilitres of one counted per 100 ml). Pieces and household measures
//     ("2 eggs", "1 tbsp") are kept as written, uncounted, until the person types a weight.
//   - Mass and volume are never converted into each other.
//   - A line that cannot be read keeps its text. Nothing is dropped silently, and nothing already
//     saved is overwritten: a plan with the same content is recognised and skipped, one with the
//     same name but other content is saved under a new name.
import { readMealText, readFoodLine, readUnit, readNumber, readTime, readMealHeading, fold, DAY_NAMES_PT } from './food-lines.js'
import { matchFood } from './food-match.js'
import { readSource, kindOf, ImportError, MAX_FILE, MAX_TEXT_FILE } from './import-source.js'
import { itemFromFood, foodById, plansOf, readPlan, SLOTS, MAX_MEALS_PLAN, MAX_ITEMS, MAX_LOOSE } from './nutrition.js'

export { ImportError, kindOf, MAX_FILE, MAX_TEXT_FILE }
export const MAX_PLANS = 7

let seq = 0
const lineId = () => 'l' + (++seq)

/* ---------------------------------------------------------- the draft --- */
//
// draft = { source: { file, kind }, title, notes: [], repeated, plans: [plan] }
// plan  = { name, day: 0-6|null, note, meals: [meal] }
// meal  = { slot, label, time, note, unassigned, lines: [line] }
// line  = { id, raw, name, note, n, unit, kind, amt?, uncertain: [], match: { level, candidates: [ids] }, foodId?, item?, skip? }

const lineFrom = f => ({
  id: lineId(), raw: f.raw, name: f.name, note: f.note || '', n: f.n ?? null, unit: f.unit || null, kind: f.kind || null,
  ...(f.amt != null ? { amt: f.amt } : {}), uncertain: [...(f.uncertain || [])], match: { level: 'none', candidates: [] },
})

const emptyMeal = (slot = 'snack') => ({ slot, label: '', time: '', note: '', unassigned: false, lines: [] })

/** Attach each line's best catalogue food (a sure one is chosen, the rest offered). Returns the draft. */
export function matchDraft(S, draft, lang = 'pt') {
  for (const plan of draft.plans) for (const meal of plan.meals) for (const line of meal.lines) {
    if (line.item || line.foodId || line.match.level === 'user') continue
    const m = matchFood(S, line.name, lang)
    line.match = { level: m.level, candidates: m.candidates.map(f => f.id) }
    if (m.food) line.foodId = m.food.id
  }
  return draft
}

const planName = (title, file, fallback) => (title || String(file || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim() || fallback || 'Plano importado').slice(0, 80)

/* ------------------------------------------------------------- text ---- */

/** A draft from plain text (a .txt, a pasted paragraph, the lines of a PDF or a Word file). */
export function draftFromText(text, { file = '', kind = 'text', dayName = d => DAY_NAMES_PT[d], fallbackName = '' } = {}) {
  const t = readMealText(text)
  if (!t.days.length) throw new ImportError('nothing-found')
  const base = planName(t.title, file, fallbackName)
  const plans = t.days.map(day => ({
    name: t.weekly && day.day != null ? (base + ' · ' + dayName(day.day)).slice(0, 80) : base,
    day: day.day, note: '',
    meals: day.meals.map(m => ({ ...emptyMeal(m.slot), label: m.label, time: m.time, note: m.note, unassigned: m.unassigned, lines: m.items.map(lineFrom) })),
  }))
  if (t.notes.length) plans[0].note = t.notes.join(' ').slice(0, 500)
  return { source: { file, kind }, title: t.title, notes: t.notes, repeated: t.repeated, plans }
}

/* -------------------------------------------------------- csv / xlsx --- */

const COLS = [
  ['meal', /^(?:refeicao|refeicoes|meal|momento|periodo|horario da refeicao)$/],
  ['time', /^(?:horario|hora|time|hour|h)$/],
  ['food', /^(?:alimento|alimentos|food|foods|item|itens|descricao|produto|ingrediente|ingredientes|name|nome)$/],
  ['qty', /^(?:quantidade|qtd|qtde|quant|amount|quantity|qty|porcao|medida|gramas|peso)$/],
  ['unit', /^(?:unidade|unit|und|un|medida caseira)$/],
  ['note', /^(?:observacao|observacoes|obs|nota|notas|notes|note|comentario|comentarios)$/],
  ['day', /^(?:dia|day|dia da semana)$/],
  ['done', /^(?:comprado|comprada|bought|checked|ok|feito|done|marcado)$/],
]

/** Which column holds what, from a header row: { meal: 0, food: 2, ... } or null when there is no food column. */
export function columnsOf(header) {
  const map = {}
  header.forEach((h, i) => {
    const k = fold(String(h ?? '')).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    for (const [name, re] of COLS) if (map[name] == null && re.test(k)) { map[name] = i; break }
  })
  return map.food != null ? map : null
}

export const truthy = v => /^(?:sim|s|yes|y|true|1|x|ok|v|✓|✔|comprado|comprada|bought|done|feito)$/.test(fold(String(v ?? '')).trim())

/** One food from a row's cells (food text, quantity cell, unit cell), the way a typed line would read. */
export function foodFromCells(food, qty, unit) {
  const f = readFoodLine(String(food ?? ''))
  if (!f || !f.name) return null
  const q = String(qty ?? '').trim(), u = String(unit ?? '').trim()
  if (!q && !u) return f
  if (f.n != null) return f   // the quantity was already in the food cell ("Rice 100 g")
  const num = readNumber(q)
  const asLine = readFoodLine(`x ${q} ${u}`.trim())   // "100 g", "2 fatias": a unit the reader knows
  if (asLine && asLine.n != null && asLine.unit) {
    return { ...f, n: asLine.n, unit: asLine.unit, kind: asLine.kind, ...(asLine.amt != null ? { amt: asLine.amt } : {}), uncertain: f.uncertain.filter(x => x !== 'no-quantity').concat(asLine.uncertain.filter(x => x === 'range')) }
  }
  if (num != null && num > 0) {
    // A number with a unit this reader does not know ("2 | ovos"), or with no unit at all: kept, as pieces when a word came with it.
    return { ...f, n: num, unit: u ? fold(u) : null, kind: u ? 'count' : null, uncertain: f.uncertain.filter(x => x !== 'no-quantity').concat(u ? [] : ['no-unit']) }
  }
  return f
}

/** A draft from table rows (CSV, a spreadsheet sheet, a Word table), or null when no row looks like a header with a food column. */
export function draftFromRows(rows, { file = '', kind = 'table', dayName = d => DAY_NAMES_PT[d], fallbackName = '' } = {}) {
  const at = rows.slice(0, 8).findIndex(r => columnsOf(r))
  if (at < 0) return null
  const cols = columnsOf(rows[at])
  const cell = (r, k) => (cols[k] != null ? String(r[cols[k]] ?? '').trim() : '')
  const byDay = new Map()
  let repeated = 0
  let last = null
  for (const r of rows.slice(at + 1)) {
    if (!r.some(c => String(c ?? '').trim())) continue
    const f = foodFromCells(cell(r, 'food'), cell(r, 'qty'), cell(r, 'unit'))
    if (!f) continue
    f.raw = r.map(c => String(c ?? '').trim()).filter(Boolean).join(' | ').slice(0, 200)   // the row as it was
    if (cell(r, 'note')) f.note = [f.note, cell(r, 'note')].filter(Boolean).join('; ').slice(0, 200)
    const mealText = cell(r, 'meal')
    const head = mealText ? readMealHeading(mealText) || { slot: 'snack', label: mealText.slice(0, 40), time: '' } : null
    const time = readTime(cell(r, 'time')) || (head ? head.time : '')
    const dayText = fold(cell(r, 'day'))
    const dayIdx = dayText ? ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'].findIndex(d => dayText.startsWith(d.slice(0, 3))) : -1
    const dayKey = dayIdx >= 0 ? dayIdx : null
    if (!byDay.has(dayKey)) byDay.set(dayKey, [])
    const meals = byDay.get(dayKey)
    const key = head ? head.slot + '|' + head.label + '|' + time + '|' + mealText : 'x'
    if (!last || last.key !== key || last.day !== dayKey) {
      const m = { ...emptyMeal(head ? head.slot : 'snack'), label: head ? head.label : '', time, unassigned: !head, lines: [] }
      meals.push(m)
      last = { key, day: dayKey, meal: m }
    }
    if (last.meal.lines.some(l => l.raw === f.raw && l.n === f.n && l.unit === f.unit)) { repeated++; continue }
    last.meal.lines.push(lineFrom(f))
  }
  if (!byDay.size) throw new ImportError('nothing-found')
  const base = planName('', file, fallbackName)
  const weekly = [...byDay.keys()].some(k => k != null)
  const plans = [...byDay.entries()].sort((a, b) => (a[0] ?? -1) - (b[0] ?? -1)).map(([d, meals]) => ({
    name: weekly && d != null ? (base + ' · ' + dayName(d)).slice(0, 80) : base, day: d, note: '', meals,
  }))
  return { source: { file, kind }, title: '', notes: [], repeated, plans }
}

/* -------------------------------------------------------------- json --- */

const arr = v => (Array.isArray(v) ? v : [])
const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v))

function mealFromJSON(m) {
  const head = readMealHeading(str(m.slot || m.name || m.meal || m.label || m.refeicao)) || null
  const slot = SLOTS.includes(m.slot) ? m.slot : head ? head.slot : 'snack'
  const label = str(m.label || (head ? head.label : '') || (!SLOTS.includes(m.slot) && !head ? m.name || m.meal || m.refeicao || '' : '')).slice(0, 40)
  const lines = []
  for (const it of [...arr(m.items), ...arr(m.foods), ...arr(m.alimentos)]) {
    if (!it || typeof it !== 'object') { const f = readFoodLine(str(it)); if (f && f.name) lines.push(lineFrom(f)); continue }
    // An item of ours: figures per 100 g and an amount. It keeps them as they are.
    if (it.per && typeof it.per === 'object' && it.amt != null && (it.base === 'g' || it.base === 'ml')) {
      const l = lineFrom({ raw: str(it.name), name: str(it.name), note: str(it.note), n: Number(it.amt), unit: it.base, kind: it.base, amt: Number(it.amt) })
      l.item = it
      l.match = { level: 'user', candidates: [] }
      lines.push(l); continue
    }
    const f = foodFromCells(str(it.name || it.food || it.alimento || it.item), it.quantity ?? it.amount ?? it.qty ?? it.quantidade ?? it.amt ?? '', str(it.unit || it.unidade || it.base))
    if (!f) continue
    if (it.note || it.obs || it.observacao) f.note = [f.note, str(it.note || it.obs || it.observacao)].filter(Boolean).join('; ').slice(0, 200)
    lines.push(lineFrom(f))
  }
  for (const l of arr(m.loose)) {
    if (!l || typeof l !== 'object' || !l.name) continue
    const f = lineFrom({ raw: str(l.raw || l.name), name: str(l.name), note: str(l.note), n: l.n ?? null, unit: l.unit || null, kind: readUnit(str(l.unit))?.kind || (l.unit ? 'count' : null) })
    f.match = { level: 'user', candidates: [] }
    lines.push(f)
  }
  if (!lines.length) return null
  return { ...emptyMeal(slot), label, time: readTime(str(m.time || m.horario || m.hora)), note: str(m.note || m.obs || m.observacao).slice(0, 500), unassigned: !SLOTS.includes(m.slot) && !head && !label, lines }
}

/** A draft from parsed JSON, or null when it is not a meal plan at all. */
export function draftFromJSON(data, { file = '', dayName = d => DAY_NAMES_PT[d], fallbackName = '' } = {}) {
  const docs = []
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (Array.isArray(data.plans)) docs.push(...data.plans)
    else if (Array.isArray(data.days)) data.days.forEach((d, i) => docs.push({ ...d, name: str(d.name) || (str(data.name || data.title) + ' · ' + dayName(Number.isInteger(d.day) ? d.day : (i + 1) % 7)) }))
    else docs.push(data)
  } else if (Array.isArray(data)) docs.push({ meals: data })
  const plans = []
  for (const d of docs.slice(0, MAX_PLANS)) {
    if (!d || typeof d !== 'object') continue
    const meals = arr(d.meals).map(m => (m && typeof m === 'object' ? mealFromJSON(m) : null)).filter(Boolean)
    if (!meals.length) continue
    plans.push({ name: planName(str(d.name || d.title), file, fallbackName), day: null, note: str(d.note || d.notes || d.obs).slice(0, 500), meals })
  }
  if (!plans.length) return null
  return { source: { file, kind: 'json' }, title: '', notes: [], repeated: 0, plans }
}

/* ------------------------------------------------------------- files --- */

/**
 * A file read into a draft. `bytes` is the file's content (Uint8Array), `name` its file name.
 * Throws ImportError with a `code` the screen words: 'too-large', 'image', 'scan' (a PDF with no
 * text), 'encrypted', 'unsupported', 'no-inflate', 'bad-file' or 'nothing-found'.
 */
export async function readMealPlanBytes(bytes, name, opts = {}) {
  const src = await readSource(bytes, name)
  const base = { ...opts, file: name }
  if (src.kind === 'json') {
    const d = draftFromJSON(src.json, base)
    if (!d) throw new ImportError('nothing-found')
    return d
  }
  const text = src.lines.length ? safe(() => draftFromText(src.lines.join('\n'), { ...base, kind: src.kind })) : null
  const grids = src.grids.map(g => safe(() => draftFromRows(g, { ...base, kind: src.kind }))).filter(Boolean)
  // A document is usually text with a table or two inside, and a spreadsheet is usually a table.
  // Both are read; a table's foods join the text's plan as meals of their own (marked for review),
  // never in place of it.
  const hasMeals = text && text.plans.some(p => p.meals.some(m => !m.unassigned))
  if (src.kind === 'xlsx' || src.kind === 'csv') { if (grids.length) return grids[0] }
  if (hasMeals) { for (const g of grids) text.plans[0].meals.push(...g.plans.flatMap(p => p.meals).slice(0, 4)); return text }
  if (grids.length) return grids[0]
  if (text) return text
  throw new ImportError('nothing-found')
}

const safe = fn => { try { return fn() } catch (e) { if (e instanceof ImportError) return null; throw e } }

/* ---------------------------------------------------- draft to plans --- */

/**
 * The entry one reviewed line becomes in a plan: { item } (counted, with figures) or { loose } (kept
 * as written). A counted item needs a chosen food whose base agrees with the written unit (g with
 * g, ml with ml) and an amount; everything else stays loose, with its original text.
 */
export function lineEntry(S, line, lang = 'pt') {
  if (line.item) return { item: line.item }
  const food = line.foodId ? foodById(S, line.foodId) : null
  if (food && line.amt > 0 && (line.kind === 'g' || line.kind === 'ml') && line.kind === food.base) {
    const item = itemFromFood(food, line.amt, lang)
    if (item) return { item: { ...item, name: line.name || item.name, ...(line.note ? { note: line.note } : {}) } }
  }
  const loose = { name: line.name, raw: line.raw }
  if (line.n != null) loose.n = line.n
  if (line.unit) loose.unit = line.unit
  const notes = [line.note]
  if (food && line.amt > 0 && (line.kind === 'g' || line.kind === 'ml') && line.kind !== food.base) notes.push(`${food.name}: ${line.kind === 'g' ? 'g' : 'ml'} ≠ ${food.base}`)
  const note = notes.filter(Boolean).join('; ')
  if (note) loose.note = note
  return { loose }
}

/** Small stable hash of a string (FNV-1a), as 8 hex digits. */
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(16).padStart(8, '0') }

/** What identifies a plan's content (meals, hours, foods, amounts), not its name, so the same plan is seen twice. */
export function planSignature(plan) {
  const meals = plan.meals.map(m => [
    m.slot, m.time || '', fold(m.label || ''),
    ...m.items.map(i => 'i:' + fold(i.name) + ':' + i.base + ':' + i.amt),
    ...(m.loose || []).map(l => 'l:' + fold(l.name) + ':' + (l.n ?? '') + ':' + fold(l.unit || '')),
  ].join('|'))
  return fnv(meals.join('\n'))
}

/**
 * The reviewed draft as plans ready for withPlan: [{ name, meals, note, imported }]. Lines marked
 * `skip` are left out; meals with nothing left are dropped; more than a plan can hold is split
 * into further meals of the same plan only up to the limits, and `trimmed` says how many foods did not fit.
 */
export function draftToPlans(S, draft, { lang = 'pt', now = new Date() } = {}) {
  const at = now.toISOString().slice(0, 10)
  const out = [], indexes = []
  let trimmed = 0
  for (const [pi, p] of draft.plans.entries()) {
    const meals = []
    for (const m of p.meals) {
      const items = [], loose = []
      for (const line of m.lines) {
        if (line.skip) continue
        const e = lineEntry(S, line, lang)
        if (e.item) { if (items.length < MAX_ITEMS) items.push(e.item); else trimmed++ } else if (loose.length < MAX_LOOSE) loose.push(e.loose); else trimmed++
      }
      if (!items.length && !loose.length) continue
      if (meals.length >= MAX_MEALS_PLAN) { trimmed += items.length + loose.length; continue }
      meals.push({ slot: SLOTS.includes(m.slot) ? m.slot : 'snack', ...(m.label ? { label: m.label } : {}), ...(m.time ? { time: m.time } : {}), ...(m.note ? { note: m.note } : {}), items, ...(loose.length ? { loose } : {}) })
    }
    if (!meals.length) continue
    const plan = readPlan({ name: p.name, meals, note: p.note || '' })
    if (!plan) continue
    plan.imported = { ...(draft.source.file ? { file: String(draft.source.file).slice(0, 120) } : {}), at, sig: planSignature(plan) }
    out.push(plan); indexes.push(pi)
  }
  return { plans: out, trimmed, indexes }
}

/**
 * Each plan against what is already saved: { plan, status, name } where status is
 *   'same'  a saved plan has this exact content: skipped by default, nothing is added twice
 *           (`name` is still a free name, for when the person saves it again on purpose)
 *   'name'  the name is taken by a plan with other content: saved as `name` (the first "(2)", "(3)" free), the old one untouched
 *   'new'   nothing in the way
 */
export function checkDuplicates(S, plans) {
  const have = plansOf(S)
  const sigs = new Set(have.map(p => p.imported?.sig).filter(Boolean).concat(have.map(planSignature)))
  const taken = new Set(have.map(p => fold(p.name)))
  return plans.map(plan => {
    const sig = plan.imported?.sig || planSignature(plan)
    const same = sigs.has(sig)
    let name = plan.name
    if (taken.has(fold(name))) {
      for (let n = 2; n < 100; n++) { const c = plan.name.slice(0, 74) + ' (' + n + ')'; if (!taken.has(fold(c))) { name = c; break } }
    }
    taken.add(fold(name))
    sigs.add(sig)
    return { plan, status: same ? 'same' : name !== plan.name ? 'name' : 'new', name }
  })
}

/** What a draft holds, for the review header: { meals, lines, counted, kept, uncertain }, counting what would be saved now. */
export function draftSummary(S, draft, lang = 'pt') {
  let meals = 0, lines = 0, counted = 0, kept = 0, uncertain = 0
  for (const p of draft.plans) for (const m of p.meals) {
    const live = m.lines.filter(l => !l.skip)
    if (live.length) meals++
    for (const l of live) {
      lines++
      if (lineEntry(S, l, lang).item) counted++; else kept++
      if (l.uncertain.length || (l.match.level === 'candidates' && !l.foodId)) uncertain++
    }
  }
  return { meals, lines, counted, kept, uncertain }
}
