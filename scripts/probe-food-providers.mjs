// One-off probe of the public food providers, run from a GitHub-hosted runner (a network that
// can reach them). Prints status, latency and a short body sample per call. No secrets.
const UA = 'Karma/1.0 (food search probe; https://github.com/MKR3M3R/Karma)'
const out = []
async function hit(name, url, init = {}, timeout = 30000) {
  const t0 = Date.now()
  try {
    const r = await fetch(url, { ...init, headers: { Accept: 'application/json', 'User-Agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(timeout) })
    const text = await r.text()
    let n = null
    try { const j = JSON.parse(text); n = j.products?.length ?? j.hits?.length ?? j.foods?.length ?? (j.product ? 1 : j.count ?? null) } catch {}
    out.push({ name, status: r.status, ms: Date.now() - t0, results: n, cors: r.headers.get('access-control-allow-origin'), retryAfter: r.headers.get('retry-after'), sample: text.slice(0, 160).replace(/\s+/g, ' ') })
  } catch (e) { out.push({ name, error: e.name + ': ' + e.message, ms: Date.now() - t0 }) }
}
const F = 'code,product_name,product_name_en,brands,nutriments'
await hit('off v1 search.pl "banana"', `https://world.openfoodfacts.org/cgi/search.pl?search_terms=banana&search_simple=1&action=process&json=1&page_size=12&fields=${F}`)
await hit('off v1 search.pl "arroz"', `https://world.openfoodfacts.org/cgi/search.pl?search_terms=arroz&search_simple=1&action=process&json=1&page_size=12&fields=${F}`)
await hit('off search-a-licious "banana"', `https://search.openfoodfacts.org/search?q=banana&page_size=12&fields=${F}`)
await hit('off search-a-licious "arroz"', `https://search.openfoodfacts.org/search?q=arroz&page_size=12&fields=${F}`)
await hit('off v2 barcode nutella', `https://world.openfoodfacts.org/api/v2/product/3017620422003.json?fields=${F}`)
await hit('off v2 barcode (BR) 7891000100103', `https://world.openfoodfacts.org/api/v2/product/7891000100103.json?fields=${F}`)
await hit('off v1 search.pl, Origin header', `https://world.openfoodfacts.org/cgi/search.pl?search_terms=leite&search_simple=1&action=process&json=1&page_size=5&fields=${F}`, { headers: { Origin: 'https://localhost' } })
await hit('usda DEMO_KEY "banana"', 'https://api.nal.usda.gov/fdc/v1/foods/search?api_key=DEMO_KEY', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'banana', pageSize: 5, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'] }) })
await hit('usda DEMO_KEY "chicken breast"', 'https://api.nal.usda.gov/fdc/v1/foods/search?api_key=DEMO_KEY', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'chicken breast', pageSize: 5, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'] }) })
console.log(JSON.stringify(out, null, 1))
