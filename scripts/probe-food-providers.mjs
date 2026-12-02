// Second probe: what the 503 says, the shape and quality of search-a-licious hits, its limits.
const UA = 'Karma/1.0 (food search probe; https://github.com/MKR3M3R/Karma)'
const get = async (url, init = {}) => { const t0 = Date.now(); try { const r = await fetch(url, { ...init, headers: { Accept: 'application/json', 'User-Agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(30000) }); return { r, text: await r.text(), ms: Date.now() - t0 } } catch (e) { return { err: e.name + ': ' + e.message, ms: Date.now() - t0 } } }
const F = 'code,product_name,product_name_en,brands,nutriments,lang,countries_tags'
const v1 = await get(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=banana&search_simple=1&action=process&json=1&page_size=12&fields=${F}`)
console.log('V1 status', v1.r?.status, 'ms', v1.ms, 'content-type', v1.r?.headers.get('content-type'))
console.log('V1 body text:', (v1.text || v1.err || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 500))
const v1b = await get(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=banana&json=1&page_size=3`)
console.log('V1 plain status', v1b.r?.status)
const v2 = await get(`https://world.openfoodfacts.org/api/v2/search?categories_tags_en=bananas&page_size=3&fields=code,product_name,nutriments`)
console.log('V2 search status', v2.r?.status, (v2.text || '').slice(0, 120).replace(/\s+/g, ' '))
for (const q of ['arroz integral', 'frango', 'banana', 'leite', 'pão de forma']) {
  const s = await get(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=24&fields=${F}`)
  let hits = []; try { hits = JSON.parse(s.text).hits || [] } catch {}
  const usable = hits.filter(h => h.nutriments && ['energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g'].every(k => Number.isFinite(Number(h.nutriments[k]))))
  console.log(`SAL "${q}" status ${s.r?.status} ms ${s.ms} hits ${hits.length} usable ${usable.length}`)
  console.log('  top:', hits.slice(0, 4).map(h => `${h.product_name || h.product_name_en || '?'} | ${[].concat(h.brands || []).join(',')} | kcal=${h.nutriments?.['energy-kcal_100g']}`).join('  ##  '))
  console.log('  keys of first hit:', Object.keys(hits[0] || {}).join(','))
}
const t0 = Date.now(); const codes = []
for (let i = 0; i < 25; i++) { const s = await get(`https://search.openfoodfacts.org/search?q=leite${i}&page_size=2&fields=code`); codes.push(s.r?.status ?? 'ERR') }
console.log('SAL burst of 25 in', Date.now() - t0, 'ms:', codes.join(','))
const bad = await get(`https://world.openfoodfacts.org/api/v2/product/0000000000000.json?fields=code,product_name`)
console.log('unknown barcode status', bad.r?.status, (bad.text || '').slice(0, 120))
