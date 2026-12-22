// Reading food lines out of plain text: the part of the meal-plan and shopping-list importers
// (lib/nutrition-import.js, lib/shopping-import.js) that does not care where the text came from.
// A text file, a CSV cell, a PDF page and a pasted paragraph all end up as lines, and a line is
// either a meal heading ("Almoço 12:30"), a day heading ("Segunda"), a note ("Obs: ...") or a food
// ("2 fatias de pão integral", "Arroz - 100 g", "[x] leite 1 l").
//
// Pure and offline: no network, no dependency. It reads; it never decides what the numbers mean.
//
// WHAT A QUANTITY IS
//   kind 'g' / 'ml'   a mass or a volume, written in a unit that converts EXACTLY (kg, g, l, ml,
//                     and oz / lb for mass). `amt` is then in g or ml.
//   kind 'count'      pieces: "2 ovos", "1 fatia", "1 lata". No weight is implied.
//   kind 'home'       household measures: "1 colher de sopa", "1 xícara". No volume or weight is
//                     implied: a spoon of rice and a spoon of oil weigh differently, and the
//                     importers never guess. These stay as written until the person gives grams.
// Mass and volume are never converted into each other here (that needs the food's density).

const MAX_LINE = 300

/** Lower-case, accents removed, one character in for one out so indexes still line up. */
export const fold = s => String(s ?? '').replace(/[^\u0000-\u007f]/g, c => c.normalize('NFD').replace(/[̀-ͯ]/g, '') || c).toLowerCase()

/* ------------------------------------------------------------- units ---- */

// [pattern, canonical unit, kind, factor to g or ml]. Patterns run on the folded text.
const UNIT_ROWS = [
  ['kg|kgs|kilos?|quilos?|quilogramas?|kilograms?', 'g', 'g', 1000],
  ['g|gr|grs|gramas?|grams?', 'g', 'g', 1],
  ['oz|ounces?|onças?|oncas?', 'g', 'g', 28.3495],
  ['lb|lbs|pounds?|libras?', 'g', 'g', 453.592],
  ['l|lt|lts|litros?|liters?|litres?', 'ml', 'ml', 1000],
  ['ml|mls|mililitros?|milliliters?|millilitres?', 'ml', 'ml', 1],
  ['un|und|unid|unids|unidades?|units?|pcs?', 'un', 'count'],
  ['fatias?|slices?', 'fatia', 'count'],
  ['pedacos?|pieces?', 'pedaço', 'count'],
  ['dentes?|cloves?', 'dente', 'count'],
  ['potes?|jars?', 'pote', 'count'],
  ['latas?|cans?', 'lata', 'count'],
  ['pacotes?|pcts?|packs?|packages?', 'pacote', 'count'],
  ['caixas?|cx|boxes?', 'caixa', 'count'],
  ['garrafas?|bottles?', 'garrafa', 'count'],
  ['macos?|bunch(?:es)?', 'maço', 'count'],
  ['duzias?|dozens?', 'dúzia', 'count'],
  ['sacos?|bags?', 'saco', 'count'],
  ['saches?|sachets?', 'sachê', 'count'],
  ['barras?|bars?', 'barra', 'count'],
  ['colheres? de sopa|colher de sopa|cs|tbsp|tablespoons?', 'colher de sopa', 'home'],
  ['colheres? de cha|colher de cha|cc|tsp|teaspoons?', 'colher de chá', 'home'],
  ['colheres? de cafe|colher de cafe', 'colher de café', 'home'],
  ['colheres? de sobremesa|colher de sobremesa', 'colher de sobremesa', 'home'],
  ['colheres?|spoons?', 'colher', 'home'],
  ['xicaras?|chicaras?|cups?', 'xícara', 'home'],
  ['copos?|glass(?:es)?', 'copo', 'home'],
  ['conchas?|ladles?', 'concha', 'home'],
  ['porcoes?|porcao|servings?', 'porção', 'home'],
  ['punhados?|handfuls?', 'punhado', 'home'],
  ['pitadas?|pinch(?:es)?', 'pitada', 'home'],
  ['scoops?|medidas?|doses?', 'medida', 'home'],
]
const UNIT_ALT = UNIT_ROWS.map(r => r[0]).sort((a, b) => b.length - a.length).join('|')
const unitOf = word => {
  const w = fold(word).trim()
  for (const [pat, unit, kind, factor] of UNIT_ROWS) if (new RegExp('^(?:' + pat + ')$').test(w)) return { unit, kind, factor: factor || 1 }
  return null
}

/** A unit as the importers store it: { unit, kind } for a written unit, or null. Never converts across kinds. */
export function readUnit(word) {
  const u = unitOf(word)
  return u ? { unit: u.unit, kind: u.kind } : null
}

/* ----------------------------------------------------------- numbers ---- */

const WORDS = { meia: 0.5, meio: 0.5, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 }
const GLYPHS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }

/** "1,5", "1.5", "1/2", "1 1/2", "½", "meia", "dois" as a number, or null. */
export function readNumber(text) {
  const s = fold(String(text ?? '')).trim()
  if (!s) return null
  if (s in WORDS) return WORDS[s]
  if (s in GLYPHS) return GLYPHS[s]
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (m) return +m[3] ? +m[1] + +m[2] / +m[3] : null
  m = s.match(/^(\d+)\/(\d+)$/)
  if (m) return +m[2] ? +m[1] / +m[2] : null
  m = s.match(/^(\d+)([½¼¾⅓⅔])$/)
  if (m) return +m[1] + GLYPHS[m[2]]
  m = s.match(/^(\d{1,3}(?:\.\d{3})+),(\d+)$/)            // 1.250,5
  if (m) return Number(m[1].replace(/\./g, '') + '.' + m[2])
  m = s.match(/^(\d+(?:[.,]\d+)?)$/)
  return m ? Number(m[1].replace(',', '.')) : null
}

const r2 = n => Math.round(n * 100) / 100
const NUM = String.raw`(?:\d+\s+\d\/\d|\d+\/\d+|\d+(?:[.,]\d+)?[½¼¾⅓⅔]?|[½¼¾⅓⅔]|meia|meio|uma|um|dois|duas|tres|quatro|cinco|seis)`
const RANGE = String.raw`(?:\s*(?:-|–|a|ate|to)\s*\d+(?:[.,]\d+)?)?`
const QTY_UNIT = new RegExp(String.raw`(?<![\p{L}\d])(${NUM})${RANGE}\s*(${UNIT_ALT})(?![\p{L}])`, 'iu')
const QTY_BARE = new RegExp(String.raw`^(${NUM})(?![\d/,.]*\p{L}|\s*[/:h])\s+(?=\p{L})`, 'iu')

/* ----------------------------------------------------------- headings --- */

// [pattern on folded text, slot, label ('' when the slot's own name says it)]
const MEAL_ROWS = [
  ['lanche da manha|colacao|morning snack|mid-?morning', 'snack', 'Lanche da manhã'],
  ['lanche da tarde|cafe da tarde|afternoon snack', 'snack', 'Lanche da tarde'],
  ['pre-?\\s?treino|pre-?\\s?workout', 'snack', 'Pré-treino'],
  ['pos-?\\s?treino|post-?\\s?workout', 'snack', 'Pós-treino'],
  ['ceia|supper|before bed', 'snack', 'Ceia'],
  ['cafe da manha|desjejum|breakfast', 'breakfast', ''],
  ['almoco|lunch', 'lunch', ''],
  ['jantar|dinner', 'dinner', ''],
  ['lanche|snack|merenda', 'snack', ''],
]
const TIME_FULL = /(?<![\d:])([01]?\d|2[0-3])\s*(?::\s*([0-5]\d)|h\s*([0-5]\d)?)(?!\d)/i

/** The "HH:MM" in `text` ("07:00", "7h30", "às 12h"), or ''. */
export function readTime(text) {
  const m = String(text ?? '').match(TIME_FULL)
  if (!m) return ''
  const h = String(Number(m[1])).padStart(2, '0')
  const min = m[2] ?? m[3] ?? '00'
  return h + ':' + min
}

const DAYS = [
  ['domingo|sunday|dom', 0], ['segunda(?:-feira)?|monday|seg', 1], ['terca(?:-feira)?|tuesday|ter', 2],
  ['quarta(?:-feira)?|wednesday|qua', 3], ['quinta(?:-feira)?|thursday|qui', 4], ['sexta(?:-feira)?|friday|sex', 5], ['sabado|saturday|sab', 6],
]
export const DAY_NAMES_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const BULLET = /^\s*(?:[-–—•*·▪●○◦▫■□☐☑✓✔>]+|\d{1,2}\s*[.)](?=\s)|\(\s?\d{1,2}\s?\))\s*/u
const CHECK = /^\s*(?:\[\s*([xX✓✔ ]?)\s*\]|(☑|✓|✔)|(☐|□))\s*/u
const NOTE = /^(?:obs(?:ervacao|ervacoes|erva[cç]ões)?|nota|notas|note|notes|dica|atencao|importante|lembrete|ps)\s*[:.\-–]\s*(.*)$/i

const clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()

/** A meal heading's { slot, label, time } or null. A heading is a short line that starts with a meal word and carries no quantity. */
export function readMealHeading(line) {
  const raw = clean(line).replace(/^#+\s*/, '').replace(BULLET, '').replace(/[*_]+/g, '').trim()
  if (!raw || raw.length > 60) return null
  const stripped = raw.replace(/[:\-–—]+\s*$/, '').trim()
  const f = fold(stripped)
  const head = f.replace(/^(?:\d{1,2}\s*[:h]\s*\d{0,2}\s*(?:h|hs)?\s*[-–—:]?\s*|as\s+|às\s+|a\s+)/, '').replace(/^(?:\d{1,2}[ºo°]?\s*(?:refeicao|meal)\s*[-–—:]?\s*)/, '')
  for (const [pat, slot, label] of MEAL_ROWS) {
    const m = head.match(new RegExp('^(?:' + pat + ')(?![\\p{L}])', 'u'))
    if (!m) continue
    const rest = head.slice(m[0].length)
    if (QTY_UNIT.test(rest)) return null
    if (/[a-z]{4,}/.test(rest.replace(/\b(?:as|às|a|h|hs|hrs?|ate|horario|time|de|da|do|em)\b/g, ''))) return null   // "almoço de domingo na casa da..." is a sentence, not a heading
    return { slot, label, time: readTime(stripped) }
  }
  return null
}

/** A weekday heading ("Segunda", "Terça-feira:") as 0 (Sunday) to 6, or null. */
export function readDayHeading(line) {
  const raw = clean(line).replace(/^#+\s*/, '').replace(BULLET, '').replace(/[*_:.\-–—]+\s*$/, '').trim()
  if (!raw || raw.length > 24) return null
  const f = fold(raw)
  for (const [pat, n] of DAYS) if (new RegExp('^(?:' + pat + ')$', 'u').test(f)) return n
  return null
}

/* -------------------------------------------------------------- items ---- */

const trimName = s => clean(s).replace(/^(?:de|do|da|dos|das|of|e|and)\s+/i, '').replace(/^[\s:;,.\-–—/|]+|[\s:;,.\-–—/|]+$/g, '').trim()

/**
 * One food line, read. Returns:
 *   { raw, name, note, n, unit, kind, amt?, checked, uncertain: [..] }
 * `amt` (grams or millilitres) exists only for a mass or volume unit. `uncertain` lists why the
 * reading may be off ('alternative', 'range', 'no-quantity', 'no-name'), so the review screen can
 * flag it and nothing is silently trusted.
 */
export function readFoodLine(line, { trailingCount = false } = {}) {
  const raw = clean(line).slice(0, MAX_LINE)
  if (!raw) return null
  let rest = raw
  let checked = null
  rest = rest.replace(/^\s*[-–—•*·>]+\s+(?=\[|[☐☑✓✔□])/u, '')   // "- [x] milk": the dash first, then the box
  const ck = rest.match(CHECK)
  if (ck) { checked = !!(ck[2] || (ck[1] && ck[1].trim())); rest = rest.slice(ck[0].length) }
  rest = rest.replace(BULLET, '').trim()
  if (!rest) return null
  const uncertain = []
  const notes = []

  // "pão ou tapioca": the first option is the item, the others are kept as a note, never lost.
  const alt = rest.split(/\s+(?:ou|or)\s+/i)
  if (alt.length > 1) { rest = alt[0]; notes.push('ou ' + alt.slice(1).join(' ou ')); uncertain.push('alternative') }

  // Anything in brackets that is not a quantity is a remark about the food.
  const fk = fold(rest)
  let n = null, unit = null, kind = null, amt, rangeHit = false
  let m = fk.match(QTY_UNIT)
  let name = rest
  if (m) {
    const num = readNumber(m[1])
    const u = unitOf(m[2])
    if (num != null && u) {
      n = r2(num); unit = u.unit; kind = u.kind
      if (kind === 'g' || kind === 'ml') { amt = r2(num * u.factor); n = amt }
      rangeHit = /\d\s*(?:-|–|a|ate|to)\s*\d/.test(fk.slice(m.index, m.index + m[0].length))
      name = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length)
    }
  } else if ((m = fk.match(QTY_BARE))) {
    const num = readNumber(m[1])
    if (num != null) { n = r2(num); unit = 'un'; kind = 'count'; name = rest.slice(m[0].length) }
  } else if (trailingCount && (m = rest.match(/^(.*\p{L}.*?)[\s:–-]+(\d{1,3})$/u))) {
    // A shopping list's "ovos 12": a bare number after the name is a count, flagged because no unit was written.
    n = Number(m[2]); unit = 'un'; kind = 'count'; name = m[1]; uncertain.push('no-unit')
  }
  if (rangeHit) uncertain.push('range')

  // Parenthetical remarks leave the name and go to the note.
  name = name.replace(/\(([^)]*)\)/g, (_, inner) => { if (clean(inner)) notes.push(clean(inner)); return ' ' }).replace(/\[([^\]]*)\]/g, ' ')
  // "Arroz: 4 colheres" leaves "Arroz:"; "Arroz - 100 g" leaves "Arroz -".
  const tail = name.split(/\s+[-–—]\s+|:\s+/)
  if (tail.length > 1 && n != null) name = tail[0]
  name = trimName(name)
  if (!name) uncertain.push('no-name')
  if (n == null) uncertain.push('no-quantity')
  const out = { raw: clean(raw.replace(/^\s*[-–—•*·>]+\s+(?=\[|[☐☑✓✔□])/u, '').replace(CHECK, '').replace(BULLET, '')), name, note: clean(notes.join('; ')).slice(0, 200), n, unit, kind, checked, uncertain }
  if (amt != null) out.amt = amt
  return out
}

/** Split one line that lists several foods ("Pão (2 fatias), queijo (30 g); café") into its foods' lines. */
export function splitFoods(line) {
  const s = clean(line)
  const parts = []
  let depth = 0, cur = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1)
    if (depth === 0 && (c === ';' || (c === ',' && !(/\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || ''))))) { parts.push(cur); cur = ''; continue }
    cur += c
  }
  parts.push(cur)
  const out = []
  for (const p of parts.map(clean).filter(Boolean)) {
    // A piece that is only a quantity ("1 unidade") belongs to the food before it.
    const f = readFoodLine(p)
    const alone = !f || !f.name
    if (alone && out.length) out[out.length - 1] += ', ' + p
    else out.push(p)
  }
  return out
}

/**
 * A text read into meals: { title, days: [{ day, meals: [{ slot, label, time, note, items, unassigned }] }], notes }.
 * `day` is 0 to 6 when the text has weekday headings, else null (one day). Lines before the first
 * meal heading go to a meal marked `unassigned`, so nothing is dropped and the review asks where
 * they belong. Exact repeated lines inside a meal are dropped once and counted in `repeated`.
 */
export function readMealText(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  const days = []
  const notes = []
  let title = ''
  let repeated = 0
  let day = null, meal = null, cur = null
  const startDay = d => { cur = { day: d, meals: [] }; days.push(cur); meal = null }
  const startMeal = h => {
    if (!cur) startDay(null)
    meal = { slot: h.slot, label: h.label, time: h.time, note: '', items: [], unassigned: false }
    cur.meals.push(meal)
  }
  for (const line0 of lines) {
    const line = clean(line0)
    if (!line) continue
    const dh = readDayHeading(line)
    if (dh != null) { day = dh; startDay(dh); continue }
    const mh = readMealHeading(line)
    if (mh) { startMeal(mh); continue }
    const nm = line.replace(BULLET, '').match(NOTE)
    if (nm) { (meal ? (meal.note = clean(meal.note + ' ' + nm[1])) : notes.push(clean(nm[1]))); continue }
    if (!title && !days.length && !/\d/.test(line) && /(?:plano|dieta|card[aá]pio|alimentar|meal plan|diet|menu)/i.test(fold(line))) { title = line.replace(/^#+\s*/, '').slice(0, 80); continue }
    const foods = splitFoods(line).map(readFoodLine).filter(Boolean)
    if (!foods.length) continue
    if (!meal) { startMeal({ slot: 'snack', label: '', time: '' }); meal.unassigned = true }
    for (const f of foods) {
      if (!f.name) continue
      if (meal.items.some(x => x.raw === f.raw)) { repeated++; continue }
      meal.items.push(f)
    }
  }
  return { title, days: days.filter(d => d.meals.length), notes, repeated, weekly: days.some(d => d.day != null) }
}

/** A shopping text read into items: [{ ...readFoodLine, section? }] (a line ending in ":" starts a section, kept as `section`). */
export function readListText(text) {
  const out = []
  let section = ''
  for (const line0 of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = clean(line0)
    if (!line) continue
    if (/^[^\d\[☐☑✓✔]{2,40}:$/u.test(line.replace(BULLET, '')) && !readFoodLine(line.replace(/:$/, '')).n) { section = line.replace(BULLET, '').replace(/:$/, ''); continue }
    for (const part of splitFoods(line)) {
      const f = readFoodLine(part, { trailingCount: true })
      if (f && f.name) out.push(section ? { ...f, section } : f)
    }
  }
  return out
}
