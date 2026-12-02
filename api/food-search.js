const USDA = 'https://api.nal.usda.gov/fdc/v1/foods/search';
// Open Food Facts text search. The legacy cgi/search.pl endpoint answered "503 Page temporarily
// unavailable" to the exact query this module used to send (checked from a GitHub-hosted runner,
// 2026-12-02), while the search service the project recommends for text search answered 200 in
// under a second. It is the first choice; the legacy endpoint, with the smallest query that still
// worked, is only the fallback when the search service fails.
const OFF_SEARCH = 'https://search.openfoodfacts.org/search';
const OFF_LEGACY = 'https://world.openfoodfacts.org/cgi/search.pl';
const OFF_PRODUCT = 'https://world.openfoodfacts.org/api/v2/product/';
const MAX_RESULTS = 12;
const OFF_MIN_INTERVAL_MS = 2000;
const OFF_PAGE = 40;   // many products have no complete label: ask for more than are shown
const offCache = new Map();
let offNextAt = 0;

const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;
function fdcFood(food) {
  const nutrients = Array.isArray(food?.foodNutrients) ? food.foodNutrients : [];
  // The nutrient number wins; the name is only a fallback. "Energy" appears twice in many foods,
  // in kcal (1008) and in kJ (1062), so a name match must never pick the kJ row as kcal.
  const isKj = n => String(n?.unitName || '').toLowerCase() === 'kj' || String(n?.nutrientNumber) === '1062';
  const find = (number, name) => finite((nutrients.find(n => String(n.nutrientNumber) === number)
    || nutrients.find(n => n.nutrientName?.toLowerCase() === name && !isKj(n)))?.value);
  const kj = finite(nutrients.find(isKj)?.value);
  const kcal = find('1008', 'energy') ?? (kj == null ? null : kj / 4.184);
  const p = find('1003', 'protein');
  const c = find('1005', 'carbohydrate, by difference');
  const f = find('1004', 'total lipid (fat)');
  if (!food.fdcId || !food.description || kcal == null || p == null || c == null || f == null) return null;
  return { id: `usda-${food.fdcId}`, src: 'external', source: 'USDA FoodData Central', name: String(food.description).slice(0, 120), brand: String(food.brandOwner || food.brandName || '').slice(0, 80), base: 'g', kcal: Math.round(kcal), p, c, f, ...(find('1079', 'fiber, total dietary') != null ? { fiber: find('1079', 'fiber, total dietary') } : {}) };
}
function offFood(product) {
  const n = product?.nutriments || {};
  const kcal = finite(n['energy-kcal_100g'] ?? (finite(n['energy_100g']) == null ? null : Number(n['energy_100g']) / 4.184));
  const p = finite(n.proteins_100g), c = finite(n.carbohydrates_100g), f = finite(n.fat_100g);
  const name = String(product?.product_name || product?.product_name_en || '').trim();
  if (!product?.code || !name || kcal == null || p == null || c == null || f == null) return null;
  const code = String(product.code);
  return { id: `off-${code.slice(0, 32)}`, src: 'external', source: 'Open Food Facts', name: name.slice(0, 120), brand: String(product.brands || '').slice(0, 80), ...(/^\d{8,14}$/.test(code) ? { barcode: code } : {}), base: 'g', kcal: Math.round(kcal), p, c, f, ...(finite(n.fiber_100g) != null ? { fiber: finite(n.fiber_100g) } : {}) };
}

const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wordsOf = text => fold(text).split(/[^a-z0-9]+/).filter(w => w.length >= 2);

/** The text search matches brands and tags too ("frango" the brand of a chocolate). Foods whose own name carries the query come first, those with none of its words are dropped. */
export function rankByName(query, foods) {
  const q = wordsOf(query);
  if (!q.length) return foods;
  const scored = foods.map((food, i) => {
    const name = wordsOf(food.name);
    return { food, i, hit: q.filter(w => name.some(n => n === w || n.startsWith(w))).length };
  }).filter(x => x.hit > 0);
  return scored.sort((a, b) => (b.hit === q.length) - (a.hit === q.length) || b.hit - a.hit || a.i - b.i).map(x => x.food);
}

// A hit from the search service, in the shape offFood() reads: its brands come as a list or as a
// tag with a language prefix ("xx:Dia").
const hitProduct = hit => ({
  ...hit,
  brands: [].concat(hit?.brands || []).map(b => String(b).replace(/^[a-z]{2,3}:/i, '')).filter(Boolean).join(', '),
});

/** One request, told apart by what went wrong: no answer (timeout, network), a refusal (status), or an answer that is not JSON. */
async function get(url, init, fetchImpl, timeoutMs) {
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
  let r;
  try { r = await fetchImpl(url, { ...init, signal }); }
  catch (e) { return { ok: false, reason: e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network' }; }
  if (!r.ok) return { ok: false, reason: 'http', status: r.status };
  try { return { ok: true, data: await r.json() }; } catch { return { ok: false, reason: 'parse', status: r.status }; }
}
const failed = r => ({ state: 'error', reason: r.reason, ...(r.status ? { status: r.status } : {}) });

async function offByBarcode(q, fetchImpl, timeoutMs) {
  const r = await get(`${OFF_PRODUCT}${q}.json?fields=code,product_name,product_name_en,brands,nutriments`, { headers: OFF_HEADERS }, fetchImpl, timeoutMs);
  if (!r.ok) return { provider: failed(r), foods: [] };
  const product = r.data?.status === 1 && r.data.product ? r.data.product : null;
  return { provider: { state: 'ok', via: 'barcode' }, foods: [product].filter(Boolean).map(offFood).filter(Boolean) };
}

async function offByName(q, fetchImpl, timeoutMs) {
  const url = new URL(OFF_SEARCH);
  url.search = new URLSearchParams({ q, page_size: String(OFF_PAGE), fields: 'code,product_name,product_name_en,brands,nutriments,lang' });
  const first = await get(url, { headers: OFF_HEADERS }, fetchImpl, timeoutMs);
  if (first.ok) {
    const hits = Array.isArray(first.data?.hits) ? first.data.hits : [];
    return { provider: { state: 'ok', via: 'search' }, foods: rankByName(q, hits.map(hitProduct).map(offFood).filter(Boolean)) };
  }
  const legacy = new URL(OFF_LEGACY);
  legacy.search = new URLSearchParams({ search_terms: q, json: '1', page_size: String(MAX_RESULTS) });
  const second = await get(legacy, { headers: OFF_HEADERS }, fetchImpl, timeoutMs);
  if (second.ok) {
    const products = Array.isArray(second.data?.products) ? second.data.products : [];
    return { provider: { state: 'ok', via: 'legacy' }, foods: rankByName(q, products.map(offFood).filter(Boolean)) };
  }
  return { provider: failed(first), foods: [] };   // the first failure is the one that explains
}

async function usdaByName(q, usdaKey, fetchImpl, timeoutMs) {
  const r = await get(`${USDA}?api_key=${encodeURIComponent(usdaKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: q, pageSize: MAX_RESULTS, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'] }) }, fetchImpl, timeoutMs);
  if (!r.ok) return { provider: failed(r), foods: [] };
  return { provider: { state: 'ok' }, foods: Array.isArray(r.data?.foods) ? r.data.foods.map(fdcFood).filter(Boolean) : [] };
}

const OFF_HEADERS = { Accept: 'application/json', 'User-Agent': 'Karma/1.0 (food search; https://github.com/MKR3M3R/Karma)' };

/**
 * Search public food sources. The USDA key is only ever sent server-to-server.
 *
 * `providers` says, for each source, whether it answered (`ok`), failed (`error`, with a `reason`:
 * timeout, network, http with its `status`, parse), was held back by the shared request limit
 * (`throttled`) or has no key (`not-configured`). An empty `foods` with every queried source `ok`
 * means nothing matched; with a source in `error` it means the question could not be answered.
 * `available` and `partial` keep the shape older clients read. The phone app calls this same
 * function itself when it has no server (frontend lib/food-lookup.js), with its own `fetchImpl`.
 */
export async function searchExternalFoods(query, { usdaKey = '', fetchImpl = globalThis.fetch, timeoutMs = 8000, now = Date.now, throttleMs = OFF_MIN_INTERVAL_MS } = {}) {
  const q = String(query || '').trim().slice(0, 80);
  if (q.length < 2) return { foods: [], available: { usda: !!usdaKey, openFoodFacts: true }, providers: {} };
  const isBarcode = /^\d{8,14}$/.test(q);
  const cacheKey = q.toLocaleLowerCase();
  const cached = offCache.get(cacheKey);
  const hit = cached && now() - cached.at < 10 * 60_000 ? cached.foods : null;
  if (cached && !hit) offCache.delete(cacheKey);
  const useOff = hit !== null || isBarcode || now() >= offNextAt;
  if (useOff && !hit && !isBarcode) offNextAt = now() + throttleMs;
  const jobs = [];
  if (!hit && useOff) jobs.push(['off', isBarcode ? offByBarcode(q, fetchImpl, timeoutMs) : offByName(q, fetchImpl, timeoutMs)]);
  if (usdaKey && !isBarcode) jobs.push(['usda', usdaByName(q, usdaKey, fetchImpl, timeoutMs)]);
  const done = Object.fromEntries(await Promise.all(jobs.map(async ([name, job]) => [name, await job])));
  const foods = hit ? [...hit] : [];
  const providers = {
    openFoodFacts: hit ? { state: 'ok', via: 'cache', count: hit.length } : !useOff ? { state: 'throttled' } : done.off.provider,
    usda: usdaKey ? (isBarcode ? { state: 'ok', via: 'skipped' } : done.usda.provider) : { state: 'not-configured' },
  };
  if (done.off?.provider.state === 'ok') {
    if (offCache.size >= 100) offCache.delete(offCache.keys().next().value);
    offCache.set(cacheKey, { at: now(), foods: done.off.foods });
    foods.push(...done.off.foods);
    providers.openFoodFacts.count = done.off.foods.length;
  }
  if (done.usda?.provider.state === 'ok') { foods.push(...done.usda.foods); providers.usda.count = done.usda.foods.length; }
  const offOk = providers.openFoodFacts.state === 'ok';
  return {
    foods: foods.slice(0, MAX_RESULTS * 2),
    available: { usda: !!usdaKey, openFoodFacts: offOk },
    partial: !offOk || providers.usda.state === 'error',
    providers,
  };
}

export { fdcFood, offFood };
