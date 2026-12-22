# Food search sources

The Nutrition food picker searches the profile's own foods and Karma's reference foods locally. After the user submits a name or an 8–14 digit barcode, it also calls `GET /api/nutrition/foods/search?q=…`. Results are normalized to nutrients per 100 g and retain the source name, brand and barcode when available, so the diary does not present community or database values as verified label data. Results can be added directly to a meal or copied into the personal food form for review and editing.

The API searches USDA FoodData Central when `USDA_API_KEY` is set and Open Food Facts for product data. The USDA key is sent only from the API process to USDA. Without a key, Open Food Facts remains available. If either provider fails, usable results from the other provider remain available and manual entry continues to work.

Configure USDA on the server with `USDA_API_KEY` (see `.env.example`). Do not put the key in frontend configuration. Obtain one through [data.gov](https://api.data.gov/signup/). FoodData Central requires the key on each API call and asks users to identify it as the data source. Its data are CC0/public domain.

Open Food Facts results are attributed in the picker. Its database is under ODbL and its individual contents under the Database Contents License; users of this feature should review the [official API usage and reuse terms](https://openfoodfacts.github.io/openfoodfacts-server/api/) before operating a public deployment. The integration identifies Karma with a custom User-Agent and throttles requests to stay below the documented 10-search-requests-per-minute limit. The UI submits external searches on Enter or the Search button, never for every keystroke.

External values are community or database records and may be incomplete or inaccurate. Products with no usable energy, protein, carbohydrate, or fat value are omitted; a missing fiber value is shown as unavailable rather than treated as zero. Values use the provider's per-100-g data. The picker does not convert mass and volume or infer household measures. The user can still add and edit food manually, and existing profile data are unchanged. The offline Android flavor remains independent of these network services; its local catalog and manual entry still work.

## Limits and shared budgets

- **Open Food Facts is shared per API process.** At most one Open Food Facts request goes out every 7 seconds for all users of the instance. A search that arrives inside that window skips Open Food Facts and the response is marked `partial`; the local catalog and USDA (if configured) still answer. Repeating the same search within 10 minutes is served from a small in-memory cache.
- **The USDA budget is shared per API process.** The API spends at most 900 FoodData Central requests per hour in total (the provider's default quota is 1,000 per hour per key's source address). One busy user can use it up for everyone until the window rolls over; the response then reports USDA as available but `partial`.
- **Per-caller limit.** Each address may make 8 food searches per minute.
- **Energy is always kcal.** USDA lists "Energy" twice (kcal, nutrient 1008, and kJ, 1062). The API reads 1008 first and only converts kJ (÷ 4.184) when no kcal value exists.
- Live behaviour against the real USDA and Open Food Facts services has not been verified from the build environment, which cannot reach them; the tests use simulated responses.
