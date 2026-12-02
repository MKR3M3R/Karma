import test from 'node:test';
import assert from 'node:assert/strict';
import { fdcFood, offFood, rankByName, searchExternalFoods } from '../food-search.js';

test('external nutrition results are normalized and incomplete labels are excluded', () => {
  assert.deepEqual(offFood({ code: '5901234123457', product_name: 'Feijão', brands: 'Marca', nutriments: { 'energy-kcal_100g': 132, proteins_100g: 8.9, carbohydrates_100g: 23.7, fat_100g: 0.5, fiber_100g: 8.7 } }), {
    id: 'off-5901234123457', src: 'external', source: 'Open Food Facts', name: 'Feijão', brand: 'Marca', barcode: '5901234123457', base: 'g', kcal: 132, p: 8.9, c: 23.7, f: 0.5, fiber: 8.7,
  });
  assert.equal(offFood({ code: '123', product_name: 'No nutrition', nutriments: {} }), null);
  assert.deepEqual(fdcFood({ fdcId: 4, description: 'Banana', foodNutrients: [
    { nutrientNumber: '1008', value: 89 }, { nutrientNumber: '1003', value: 1.1 }, { nutrientNumber: '1005', value: 22.8 }, { nutrientNumber: '1004', value: 0.3 },
  ] }), { id: 'usda-4', src: 'external', source: 'USDA FoodData Central', name: 'Banana', brand: '', base: 'g', kcal: 89, p: 1.1, c: 22.8, f: 0.3 });
});

test('search keeps USDA key server-side and still returns Open Food Facts when USDA fails', async () => {
  const calls = [];
  const result = await searchExternalFoods('banana', { usdaKey: 'private-key', now: () => 1_000_000, fetchImpl: async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('nal.usda.gov')) return { ok: false, status: 403 };
    return { ok: true, json: async () => ({ hits: [{ code: '123', product_name: 'Banana chips', nutriments: { 'energy-kcal_100g': 519, proteins_100g: 2.3, carbohydrates_100g: 58, fat_100g: 33 } }] }) };
  } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.headers['User-Agent'].startsWith('Karma/'), true);
  assert.match(calls[0].url, /search\.openfoodfacts\.org\/search\?q=banana/);
  assert.equal(calls[1].url.includes('api_key=private-key'), true);
  assert.equal(result.available.usda, true);
  assert.equal(result.partial, true);
  assert.deepEqual(result.foods.map(f => f.id), ['off-123']);
});

test('short food searches do not call either provider', async () => {
  const result = await searchExternalFoods('a', { fetchImpl: () => { throw new Error('should not fetch'); } });
  assert.deepEqual(result.foods, []);
});

test('a barcode query uses the Open Food Facts product endpoint', async () => {
  let requested = '';
  const result = await searchExternalFoods('5449000000996', { now: () => Date.now() + 20_000, fetchImpl: async url => {
    requested = String(url);
    return { ok: true, json: async () => ({ status: 1, product: { code: '5449000000996', product_name: 'Cola', nutriments: { 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 } } }) };
  } });
  assert.match(requested, /api\/v2\/product\/5449000000996\.json/);
  assert.equal(result.foods[0].barcode, '5449000000996');
  assert.equal(result.foods[0].name, 'Cola');
});

test('a cached Open Food Facts result does not hide a USDA result', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    if (String(url).includes('api.nal.usda.gov/fdc')) return { ok: true, json: async () => ({ foods: [{ fdcId: 42, description: 'USDA lentils', foodNutrients: [
      { nutrientNumber: '1008', value: 116 }, { nutrientNumber: '1003', value: 9 },
      { nutrientNumber: '1005', value: 20 }, { nutrientNumber: '1004', value: 0.4 },
    ] }] }) };
    return { ok: true, json: async () => ({ hits: [{ code: '12345678', product_name: 'OFF lentils', nutriments: {
      'energy-kcal_100g': 110, proteins_100g: 8, carbohydrates_100g: 18, fat_100g: 0.5,
    } }] }) };
  };
  const options = { usdaKey: 'server-secret', fetchImpl, now: () => 9_000_000_000_000 };
  await searchExternalFoods('lentils-cache-regression', options);
  calls.length = 0;
  const result = await searchExternalFoods('lentils-cache-regression', options);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /api\.nal\.usda\.gov\/fdc/);
  assert.deepEqual(result.foods.map(food => food.source).sort(), ['Open Food Facts', 'USDA FoodData Central']);
});

test('USDA energy: kcal (1008) is used even when the kJ row (1062) comes first, and kJ alone is converted', () => {
  const rest = [{ nutrientNumber: '1003', value: 1 }, { nutrientNumber: '1005', value: 20 }, { nutrientNumber: '1004', value: 0.5 }];
  const both = fdcFood({ fdcId: 7, description: 'Oats', foodNutrients: [
    { nutrientNumber: '1062', nutrientName: 'Energy', unitName: 'kJ', value: 1600 },
    { nutrientNumber: '1008', nutrientName: 'Energy', unitName: 'KCAL', value: 382 }, ...rest,
  ] });
  assert.equal(both.kcal, 382);
  const nameOnly = fdcFood({ fdcId: 8, description: 'Oats', foodNutrients: [
    { nutrientName: 'Energy', unitName: 'kJ', value: 1600 },
    { nutrientName: 'Energy', unitName: 'KCAL', value: 382 }, ...rest,
  ] });
  assert.equal(nameOnly.kcal, 382);
  const kjOnly = fdcFood({ fdcId: 9, description: 'Oats', foodNutrients: [{ nutrientNumber: '1062', nutrientName: 'Energy', unitName: 'kJ', value: 1046 }, ...rest] });
  assert.equal(kjOnly.kcal, 250);
});

/* ---- what each source did, and telling "nothing found" from "could not ask" ---- */

const nutriments = { 'energy-kcal_100g': 130, proteins_100g: 2.7, carbohydrates_100g: 28, fat_100g: 0.3 };
const ok = body => ({ ok: true, status: 200, json: async () => body });
const refuse = status => ({ ok: false, status, json: async () => { throw new Error('not json'); } });
// Each test gets its own clock so the shared request limit of one test never holds back the next.
let clock = 20_000_000_000_000;
const tick = () => (clock += 60_000);

test('a name search goes to the Open Food Facts search service, and brands lose their language prefix', async () => {
  const seen = [];
  const result = await searchExternalFoods('arroz integral', { now: tick, fetchImpl: async url => {
    seen.push(String(url));
    return ok({ hits: [
      { code: '111', product_name: 'Arroz integral', brands: 'xx:Dia', nutriments },
      { code: '222', product_name: 'Arroz integral cozido', brands: ['Camil', 'xx:Marca'], nutriments },
      { code: '333', product_name: 'Sem rótulo completo', brands: 'X' },   // no nutrition: left out
    ] });
  } });
  assert.equal(seen.length, 1);
  assert.match(seen[0], /^https:\/\/search\.openfoodfacts\.org\/search\?q=arroz\+integral&page_size=40/);
  assert.deepEqual(result.foods.map(f => [f.id, f.brand]), [['off-111', 'Dia'], ['off-222', 'Camil, Marca']]);
  assert.deepEqual(result.providers.openFoodFacts, { state: 'ok', via: 'search', count: 2 });
  assert.equal(result.partial, false);
});

test('results are put in order by their own name: a brand that matches the words is not a food that does', () => {
  const food = (id, name) => ({ id, name });
  const ranked = rankByName('frango grelhado', [food('a', 'Mint chocolate'), food('b', 'Frango'), food('c', 'Frango grelhado'), food('d', 'Peito de frango grelhado')]);
  assert.deepEqual(ranked.map(f => f.id), ['c', 'd', 'b']);   // all words first, then some; none of the words: out
  assert.deepEqual(rankByName('Pão', [food('a', 'Pao de forma'), food('b', 'Leite')]).map(f => f.id), ['a']);   // accents do not matter
});

test('when the search service refuses, the legacy search answers, and says so', async () => {
  const seen = [];
  const result = await searchExternalFoods('leite', { now: tick, fetchImpl: async url => {
    seen.push(String(url));
    return /search\.openfoodfacts\.org/.test(String(url)) ? refuse(503) : ok({ products: [{ code: '444', product_name: 'Leite integral', nutriments }] });
  } });
  assert.equal(seen.length, 2);
  assert.match(seen[1], /cgi\/search\.pl\?search_terms=leite&json=1/);
  assert.deepEqual(result.providers.openFoodFacts, { state: 'ok', via: 'legacy', count: 1 });
  assert.equal(result.foods.length, 1);
});

test('a source that cannot be asked is an error with its reason, never an empty answer', async () => {
  const status503 = await searchExternalFoods('cafe', { now: tick, fetchImpl: async () => refuse(503) });
  assert.deepEqual(status503.providers.openFoodFacts, { state: 'error', reason: 'http', status: 503 });
  assert.equal(status503.partial, true);
  assert.equal(status503.available.openFoodFacts, false);
  const down = await searchExternalFoods('cha', { now: tick, fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  assert.deepEqual(down.providers.openFoodFacts, { state: 'error', reason: 'network' });
  const slow = await searchExternalFoods('mate', { now: tick, fetchImpl: async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); } });
  assert.equal(slow.providers.openFoodFacts.reason, 'timeout');
  const html = await searchExternalFoods('suco', { now: tick, fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } }) });
  assert.deepEqual(html.providers.openFoodFacts, { state: 'error', reason: 'parse', status: 200 });
});

test('a source that answered with nothing is ok with a count of 0: that is "no match"', async () => {
  const result = await searchExternalFoods('zzzxqj', { now: tick, fetchImpl: async () => ok({ hits: [] }) });
  assert.deepEqual(result.foods, []);
  assert.deepEqual(result.providers.openFoodFacts, { state: 'ok', via: 'search', count: 0 });
  assert.equal(result.partial, false);
});

test('one source failing does not take the other with it, in both directions', async () => {
  const usdaBody = { foods: [{ fdcId: 1, description: 'Rice, white, cooked', foodNutrients: [
    { nutrientNumber: '1008', value: 130 }, { nutrientNumber: '1003', value: 2.7 }, { nutrientNumber: '1005', value: 28 }, { nutrientNumber: '1004', value: 0.3 }] }] };
  const offDown = await searchExternalFoods('rice', { usdaKey: 'k', now: tick, fetchImpl: async url => (/nal\.usda\.gov/.test(String(url)) ? ok(usdaBody) : refuse(503)) });
  assert.deepEqual(offDown.foods.map(f => f.id), ['usda-1']);
  assert.equal(offDown.providers.openFoodFacts.state, 'error');
  assert.equal(offDown.providers.usda.state, 'ok');
  const usdaDown = await searchExternalFoods('rice2', { usdaKey: 'k', now: tick, fetchImpl: async url => (/nal\.usda\.gov/.test(String(url)) ? refuse(429) : ok({ hits: [{ code: '555', product_name: 'Rice2 pack', nutriments }] })) });
  assert.deepEqual(usdaDown.foods.map(f => f.id), ['off-555']);
  assert.deepEqual(usdaDown.providers.usda, { state: 'error', reason: 'http', status: 429 });
});

test('no USDA key is reported as not configured, not as a failure', async () => {
  const result = await searchExternalFoods('quinoa', { now: tick, fetchImpl: async () => ok({ hits: [] }) });
  assert.deepEqual(result.providers.usda, { state: 'not-configured' });
  assert.equal(result.available.usda, false);
  assert.equal(result.partial, false);
});

test('two name searches inside the shared window: the second is throttled and says so, a barcode is not', async () => {
  const now = () => 40_000_000_000_000;
  const fetchImpl = async url => (/product\//.test(String(url))
    ? ok({ status: 1, product: { code: '7891000100103', product_name: 'Leite condensado', nutriments } })
    : ok({ hits: [{ code: '1', product_name: 'Aveia flocos', nutriments }] }));
  await searchExternalFoods('aveia', { now, fetchImpl });
  const second = await searchExternalFoods('granola', { now, fetchImpl });
  assert.deepEqual(second.providers.openFoodFacts, { state: 'throttled' });
  assert.equal(second.partial, true);
  const code = await searchExternalFoods('7891000100103', { now, fetchImpl });
  assert.equal(code.foods[0].barcode, '7891000100103');
  assert.deepEqual(code.providers.openFoodFacts, { state: 'ok', via: 'barcode', count: 1 });
});

test('an unknown barcode is "no match" (status 0), and an unreachable one is an error', async () => {
  const none = await searchExternalFoods('0000000000000', { now: tick, fetchImpl: async () => ok({ status: 0, status_verbose: 'no code or invalid code' }) });
  assert.deepEqual(none.foods, []);
  assert.equal(none.providers.openFoodFacts.state, 'ok');
  const down = await searchExternalFoods('0000000000001', { now: tick, fetchImpl: async () => refuse(502) });
  assert.deepEqual(down.providers.openFoodFacts, { state: 'error', reason: 'http', status: 502 });
});

test('the USDA key never appears in what is returned', async () => {
  const result = await searchExternalFoods('feijao', { usdaKey: 'SECRET-KEY-123', now: tick, fetchImpl: async () => refuse(500) });
  assert.equal(JSON.stringify(result).includes('SECRET-KEY-123'), false);
});
