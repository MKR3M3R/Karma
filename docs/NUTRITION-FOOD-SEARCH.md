# Food search sources

The Nutrition food picker searches the profile's own foods and Karma's reference foods locally. After the user submits a name or an 8–14 digit barcode, it also calls `GET /api/nutrition/foods/search?q=…`. Results are normalized to nutrients per 100 g and retain the source name, brand and barcode when available, so the diary does not present community or database values as verified label data. Results can be added directly to a meal or copied into the personal food form for review and editing.

The API searches USDA FoodData Central when `USDA_API_KEY` is set and Open Food Facts for product data. A phone with no server (it never paired, or the pairing is gone) asks Open Food Facts itself, natively (the same fetch the gym search uses), with the same code the server runs (`api/food-search.js`); only the words typed are sent, no key is needed and none is in the app. USDA data needs a server with a key. The offline build (no INTERNET permission) searches nothing outside the phone and says so. The USDA key is sent only from the API process to USDA. Without a key, Open Food Facts remains available. If either provider fails, usable results from the other provider remain available and manual entry continues to work.

Configure USDA on the server with `USDA_API_KEY` (see `.env.example`). Do not put the key in frontend configuration. Obtain one through [data.gov](https://api.data.gov/signup/). FoodData Central requires the key on each API call and asks users to identify it as the data source. Its data are CC0/public domain.

Open Food Facts text search goes to its search service (`search.openfoodfacts.org/search`). The legacy `cgi/search.pl` endpoint is only the fallback: queried from a GitHub-hosted runner on 2026-12-02 it answered `503 Page temporarily unavailable` to the request this module used to send, while the search service answered 200 in well under a second (the same probe also confirmed the barcode endpoint and USDA FoodData Central). Results are put in order by their own name, since the service also matches brands and tags, and products without a complete label are left out.

Open Food Facts results are attributed in the picker. Its database is under ODbL and its individual contents under the Database Contents License; users of this feature should review the [official API usage and reuse terms](https://openfoodfacts.github.io/openfoodfacts-server/api/) before operating a public deployment. The integration identifies Karma with a custom User-Agent and throttles requests to stay below the documented 10-search-requests-per-minute limit. The UI submits external searches on Enter or the Search button, never for every keystroke.

External values are community or database records and may be incomplete or inaccurate. Products with no usable energy, protein, carbohydrate, or fat value are omitted; a missing fiber value is shown as unavailable rather than treated as zero. Values use the provider's per-100-g data. The picker does not convert mass and volume or infer household measures. The user can still add and edit food manually, and existing profile data are unchanged. The offline Android flavor remains independent of these network services; its local catalog and manual entry still work.

## What the app says

Every answer carries `providers`, the state of each source: `ok` (with a count), `error` (with `reason`: `timeout`, `network`, `http` plus its `status`, or `parse`), `throttled` (held back by the shared limit), `budget` (the server's hourly USDA share is used) or `not-configured` (no key). The app turns that into one of these, so a search that found nothing is never confused with one that could not ask:

| Status | When | What the picker shows |
|---|---|---|
| ok | results, every source answered | the foods and "Searched: …" |
| partial | a source failed or was held back | the foods that were found, "Some food databases could not be reached" and the reason |
| empty | every source answered, none matched | "No matching foods found." |
| failed | no source could be asked | "The food databases could not be reached…" with the reason (for example `Open Food Facts: HTTP 503`) |
| throttled | the shared limit held the search back | "Wait a few seconds and search again" |
| unreachable | the server did not answer and there was no other route | "The server did not answer…" |
| offline build | no INTERNET permission | "This build has no network access…" |

A paired phone whose server does not answer falls back to asking Open Food Facts itself. Settings, About, Network log lists the requests the phone made.

## Checking it on your own server

- `GET /api/nutrition/foods/search?q=arroz` and read `providers`: `usda.state` is `not-configured` until `USDA_API_KEY` is set in the API container's environment, and `error` with `status: 403` means USDA refused the key.
- `openFoodFacts.state` `error` with `reason: network` or `timeout` means the API container cannot reach the internet (DNS, firewall, proxy).

## Limits and shared budgets

- **Open Food Facts is shared per API process.** At most one Open Food Facts text search goes out every 2 seconds for all users of the instance (a barcode lookup is not held back). On a phone searching for itself the window is 1 second. A search that arrives inside that window skips Open Food Facts and the response is marked `partial`; the local catalog and USDA (if configured) still answer. Repeating the same search within 10 minutes is served from a small in-memory cache.
- **The USDA budget is shared per API process.** The API spends at most 900 FoodData Central requests per hour in total (the provider's default quota is 1,000 per hour per key's source address). One busy user can use it up for everyone until the window rolls over; the response then reports USDA as available but `partial`.
- **Per-caller limit.** Each address may make 8 food searches per minute.
- **Energy is always kcal.** USDA lists "Energy" twice (kcal, nutrient 1008, and kJ, 1062). The API reads 1008 first and only converts kJ (÷ 4.184) when no kcal value exists.
- Live behaviour: the providers were probed once from a GitHub-hosted runner (2026-12-02: Open Food Facts search service, barcode endpoint and USDA FoodData Central with `DEMO_KEY` answered; the legacy search returned 503). The app itself has not been run against them on a phone from the build environment; the tests use simulated responses.
