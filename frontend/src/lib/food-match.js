// Relating the name on an imported line ("peito de frango grelhado") to a food the app already has:
// the profile's own foods first, then the reference catalogue (lib/nutrition-foods.js). Offline and
// deterministic. The match is a SUGGESTION with a level, and only a sure one is preselected:
//   'exact'       the same words (accents, case, plurals and little words like "de" ignored)
//   'likely'      one candidate clearly ahead of the rest, covering the words that were written
//   'candidates'  several possible, or only a weak one: shown as options, none chosen for you
//   'none'        nothing close
// An unsure line stays as written (lib/nutrition-import.js), it is never forced onto a food.
import { fold } from './food-lines.js'
import { REFERENCE_FOODS, foodName } from './nutrition-foods.js'
import { foodsOf } from './nutrition.js'

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'ao', 'a', 'o', 'as', 'os', 'um', 'uma', 'the', 'of', 'and', 'with', 'in', 'to'])
const stem = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)

/** The words of a food name that carry meaning, as a Set (folded, little words and plural "s" dropped). */
export const tokensOf = name => new Set(fold(name).split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(stem))

const namesOf = food => [...new Set([foodName(food, 'pt'), foodName(food, 'en'), food.name].filter(Boolean))]

function scoreOf(q, c) {
  if (!q.size || !c.size) return 0
  let hit = 0
  for (const w of q) if (c.has(w)) hit++
  if (!hit) return 0
  const union = q.size + c.size - hit
  const jaccard = hit / union
  if (hit === q.size && hit === c.size) return 1
  // Everything that was written is in the candidate ("arroz branco" in "arroz branco cozido"): strong, but short of exact.
  if (hit === q.size) return Math.max(jaccard, 0.62 + 0.04 * Math.min(hit, 3))
  return jaccard * 0.9
}

/**
 * The best foods for a written name. `S` supplies the profile's own foods.
 * Returns { level, food, candidates } where `food` is set only for 'exact' and 'likely'.
 */
export function matchFood(S, name, lang = 'pt') {
  const q = tokensOf(name)
  if (!q.size) return { level: 'none', food: null, candidates: [] }
  const pool = [...foodsOf(S), ...REFERENCE_FOODS]
  const scored = []
  for (const f of pool) {
    let best = 0
    for (const n of namesOf(f)) best = Math.max(best, scoreOf(q, tokensOf(n)))
    if (best > 0) scored.push({ f, s: best + (f.src === 'user' ? 0.001 : 0) })
  }
  scored.sort((a, b) => b.s - a.s)
  const top = scored[0]
  const candidates = scored.filter(x => x.s >= 0.3).slice(0, 3).map(x => x.f)
  if (!top || top.s < 0.3) return { level: 'none', food: null, candidates: [] }
  if (top.s >= 0.999) {
    const twins = scored.filter(x => x.s >= 0.999)
    // Two foods with the very same name (yours and a reference one): yours wins, it is the one you wrote down.
    if (twins.length === 1 || twins[0].f.src === 'user') return { level: 'exact', food: top.f, candidates }
    return { level: 'candidates', food: null, candidates }
  }
  const second = scored[1]
  if (top.s >= 0.7 && (!second || top.s - second.s >= 0.1)) return { level: 'likely', food: top.f, candidates }
  return { level: 'candidates', food: null, candidates }
}
