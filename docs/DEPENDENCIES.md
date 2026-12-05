# External dependencies and cost

Karma's rule: **no essential feature may need a server, a domain, a subscription or a paid service,
for the developer or for a user.** This file lists everything that talks to something outside the
device, whether it is essential, what the free alternative is and whether it works offline. It was
audited in code (every outbound host in `frontend/src`, `api` and `mcp`), not from memory.

Nothing here has been tested against a real device or against the live third-party services; the
automated tests use stand-ins (see "How this was tested" in the Etapa 4 report, and `npm run
test:offline`).

## The local core (needs nothing, works offline)

Workouts and plans, the exercise library (5,632 catalogue entries and the starter plans are bundled
with the app), nutrition (meals, manual foods, reference foods, meal plans, shopping lists), goals,
measurements and weigh-ins, mobility, history and statistics, settings and profile, file backup and
restore, plan import and export (`opengym_plan` JSON, CSV imports). All of it lives in the app's own
storage (`localStorage` plus a file mirror on the phones). Without internet the app starts, reads and
edits all of it.

## Optional, online, free to Karma

| Dependency | Feature | Why | Essential? | Free alternative / fallback | Offline |
|---|---|---|---|---|---|
| Open Food Facts (`world.openfoodfacts.org`, `search.openfoodfacts.org`) | Food search | Public food database | No | Manual food entry, your own foods, bundled reference foods | Search fails with a message; logging a food never needs it |
| USDA FoodData Central (`api.nal.usda.gov`) | Food search | Second source | No | Same as above | Only used with the person's own key; never required |
| OpenStreetMap Nominatim / Photon (`nominatim.openstreetmap.org`, `photon.komoot.io`) and tiles | Gym reminder: find your gym | Place search | No | Type the place by hand | Fails quietly |
| GitHub API (`api.github.com`) | Star and fork counts on the placeholder website only | Public counters | No | None needed | Not used by the app |
| YouTube (`youtube.com`, `youtube-nocookie.com`) | Exercise video links | Opens a link | No | The bundled stills and animations | Link only |
| Health Connect / Apple Health (on device) | Steps, weight, heart rate | Platform health stores | No | Manual entry | On device |
| Web Push (browser push service) | Rest-timer notifications on the web app | Browser standard, VAPID keys of your own server | No | Local notifications on the phone apps | Not on phone apps |

## Optional, needs the person's own account

| Dependency | Feature | Cost to the person | Essential? | Notes |
|---|---|---|---|---|
| AI providers: Anthropic, OpenAI (API key or ChatGPT sign-in), Google Gemini, OpenRouter, MiniMax, local Ollama / LM Studio / llama.cpp | The Coach and the diet check | Their own key and their provider's pricing and quotas; Karma sells nothing and needs no subscription | No | Bring your own key. Direct calls from the phone or your server to the provider; no Karma intermediary. Local models are free. Without any, the rule-based features still work and the Coach is simply unavailable |
| OpenRouter sign-in | Makes an OpenRouter key without copying it | Their OpenRouter credits | No | Phone: headless mode, a one-time code shown by openrouter.ai that you paste (no page of ours in between). Or paste a key |
| Strava, Hevy, calendar feeds, webhook (`INTEGRATIONS`) | Import/export, calendar | Their own account | No | File imports (CSV) always work |
| Your own Karma server (`api` + `web`, self-hosted) | Sync between devices, passkey login, Coach on the server | Wherever you run it. **Optional**; the apps work on their own ("Use on this device") | No | File backup and restore; WebDAV backup to storage you choose |

## Things Karma used to reach that it no longer does

| Was | Now |
|---|---|
| `opengym.ch/routines/index.json` (community routines) | No default library; built-in starter plans only. An admin may set an index of their own |
| `opengym.ch/openrouter/` (phone OAuth bridge) | Removed; headless code paste |
| `opengym.ch/r#…` share links, `opengym.ch/nfc?…` NFC links | Written as `opengym://…` (the old forms are still read, locally) |
| `opengym.ch` as User-Agent, OpenRouter referer, share-card footer, Health Connect policy link, MCP website | Karma name and repository |
| openGym update/release/store links | Removed in earlier steps; the updater is off until Karma has a release repository |

`opengym.ch` is no longer contacted by the app or the API. It still appears in the Android manifest
(App Links, NFC filter), `AASA`, the iOS entitlements and the inherited `website/r`, `nfc`,
`openrouter` and `routines` pages. Those are technical identifiers kept on purpose until the
identity migration (`docs/IDENTITY_INVENTORY.md`); they make no request.

## Mandatory cost that remains

None for using the app. To **distribute** a signed APK the developer needs a signing key (free to
make) and a place to host the file: GitHub Releases is free. Docker images are optional and not
published. Google Play and the App Store charge fees and are out of scope.

## Limits of the free services

Open Food Facts and the OpenStreetMap services are donated, rate-limited public services with no
guarantee of availability; the app throttles its requests, shows a clear message when they fail,
and never blocks logging a food. AI providers have their own quotas and prices, which Karma cannot
control. Karma does not promise that any free third-party service stays free or available.
