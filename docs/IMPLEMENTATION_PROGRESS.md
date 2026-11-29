# Karma — Implementation Progress

Last updated: 2026-11-29 (America/Sao_Paulo)

## Repository baseline

- Repository: `MKR3M3R/Karma`
- Base branch: `main`
- Baseline commit inspected: `dbb2abd764e9333a8e6f952549e0cbf38380539c` (merge PR #10, "Programme export (JSON, CSV) and CSV column matching")
- Working branch (2026-11-26/27, Codex environment, now retired): `codex/karma-audit-visual-validation`. Since 2026-11-28 development continues in Claude on `claude/karma-pr11-integration` (see "Current working tree"); the Codex work is preserved in a verified backup and integrated there.
- At the start (2026-11-26) the workspace had no checkout or attached worktree; a shallow, sparse checkout was created from GitHub (Codex environment, Windows host).
- Remote branch `codex/environment-check-2026-11-26` points to the same baseline commit as `main`.
- GitHub audit found PRs #1–#10, all merged to main. The observed remote branches include `feat/dashboard`, `feat/goals`, `feat/mobility`, `feat/nutrition`, `feat/onboarding`, `feat/program-io`, `feat/programme-file-import`, `fix/wrapped-copy-karma`, `rename-karma`, and the environment-check branch.

## Evidence and corrections to prior status

- PR descriptions #1–#10 are the available work history and indicate the ongoing modules (nutrition, mobility, goals, onboarding, dashboard, programme import/export) were merged.
- PR #10 says a full frontend run had one failure, fixed and followed by a targeted rerun (70 tests), but the full suite was not rerun afterward. It also says no browser validation was performed.
- PR #8 records 1,084 API tests with 0 failures, but 3 were “not counted as pass” and unexplained. Other PR descriptions reference historical pass counts, not current verification.
- Thus, the user-supplied earlier summary of all checks green is not independently supported by the current PR records; current tests will be run as the work reaches each relevant stage.

## Stage log

Status as of 2026-11-28. Rows say what was actually run; anything not listed as run was not run.

| Stage | Status | Evidence / next action |
|---|---|---|
| Audit of repository, history and PRs | Done | Baseline SHA and PR status recorded above. |
| Real-browser validation | Partly done | Chromium (Playwright) against the production build: login (phone and desktop, dark and light), boot screen, boot-failure screens (pt-BR and English), accent and language migration of saved profiles, and PDFs of the report, workout and plan printouts. Not yet seen in a browser: inner screens (training, nutrition, goals) in the light theme, printouts in pt-BR, a superset in a printout. |
| Violet default, pt-BR default | Done in source; verified by tests and in the browser | New profiles start violet and pt-BR; saved accents and languages are kept (verified in the browser: `brand`, no accent, `sky` + `de`). RTL languages are kept when selected. Native launcher icons were NOT regenerated (`@capacitor/assets` could not run in the Codex environment and has not been run since). |
| Karma identity (login, boot, printouts) | Done; verified in the browser | Karma wordmark and violet mark on login, boot screen and printouts; no `openGym`/`opengym.ch` left in the printed output; lime greens elsewhere (share cards, widgets) intentionally untouched, pending a product decision. |
| Primary button contrast | Done; verified by calculation and in the browser | Violet filled-button label is now `#0c0e12`: 5.48:1 (dark), 4.68:1 (light), measured on the real button. Increased Contrast: 9.75:1 (dark, black), 5.21:1 (light, white). |
| External nutrition search | Implemented; live providers NOT verified | USDA and Open Food Facts search, barcode, meal-direct add, library prefill, provenance, cache and limits. API tests use simulated responses. The sandbox cannot reach either service; the last live Open Food Facts call (Codex, 2026-11-26) returned HTTP 503 and no USDA key has ever been configured. kcal now reads nutrient 1008 first (kJ 1062 is never taken as kcal). |
| Regression and platform compatibility | Done for the suites | Frontend 10,258 passed, 0 failed (912 files); API 1,095 tests: 1,092 passed, 0 failed, 3 skipped (they skip when run as root, and pass as a normal user); locale parity, source-strings strict check, production build, `app-icons --check` and `git diff --check` all clean. The full frontend suite was not repeated after the contrast change (134 directly affected tests pass). |
| Docker image with the new CSP | Not run | The CSP hash in `web/Dockerfile` matches `frontend/index.html` (checked by calculation and by `csp.test.js`); the container itself was not started. |
| Builds, signing, distribution | Not done | Android variants, Wear OS, iOS/Watch targets, workflows and release scripts exist. No Android/iOS build, signing, install or publication has been run for this branch. |
| CLA | Signed; check passing | The contributor (`MKR3M3R`) posted the CLA signature comment on PR #11 on 2026-11-29 at 17:14 UTC (14:14 in São Paulo) and a `recheck` comment at 17:18 UTC. The CLA Assistant Lite check `cla` on the PR head `8fcc637` then completed with `success` at 17:18:41 UTC. This replaces the failure seen on 2026-11-27. The signature was made by the contributor in person; nothing was signed by Claude or on anyone's behalf. |
| Commit and PR update | PR merged without the fixes; fixes committed locally, not pushed | PR #11 was merged into `main` on 2026-11-29 at 17:18:29 UTC as `96507bed`, with the original head `8fcc637` and without the audit fixes. The fixes are two local commits on `claude/karma-pr11-integration` (`19ec35ec`, then a second one with the regenerated `website/api.html` and this record). Nothing has been pushed, no new PR is open, and `main` is unchanged by Claude. Publishing needs the owner's authorization. |
| CI of the merged PR head | Three failures, causes known | `frontend`: the five tests (`boot-lang` x3, `csp`, `locale-fa`), fixed in `19ec35ec` and re-run locally. `api`: the step "Generated API docs are current" (`website/api.html` was not regenerated after the new route), fixed by regenerating the file; `node scripts/build-api-docs.mjs --check` passes after that. `tests-ok` only aggregates the two. `main` still has these failures until the fixes are published; the CI run on the merge commit had not finished when last looked at. |

## Work log

Entries dated 2026-11-26 and 2026-11-27 below are the Codex-environment record (Windows host, little disk space, browser access denied), kept as history. Where they disagree with the 2026-11-28 entry or with the stage log above, the newer information wins. Superseded in particular: the browser being blocked, the ENOSPC and Windows permission failures (not seen since), "no full suite is claimed", the stated working branch, and the "next action" lines.

### 2026-11-29 — PR #11 merged; CI findings and follow-up commits

- PR #11 was signed (CLA) and merged by the contributor on 2026-11-29 (CLA comment 17:14 UTC, `recheck` 17:18 UTC, merge `96507bed` at 17:18:29 UTC). The merged tree equals the PR head `8fcc637`; the audit fixes were not part of it. `19ec35ec` has `8fcc637` (now an ancestor of `main`) as its parent, so it applies on top of `main` without conflict.
- CI logs of the PR head were read: `frontend` failed on the same five tests the local audit found; `api` failed only on the generated-docs step (`website/api.html is out of date`), which the local audit had missed because that check had not been run; `tests-ok` failed as the aggregate. All three causes reproduce locally on `main`'s tree.
- Second local commit: `website/api.html` regenerated with `node scripts/build-api-docs.mjs` (178 endpoints, 37 schemas), and this document updated. The other generated-file checks (`build-coach-assets --check`, `catalogue/build.mjs --check`) pass.
- Nothing was pushed or published, no PR was opened, and the other worktrees and the backup were not touched.

### 2026-11-28 — Integration in Claude and final adjustments

- Claude became the single development environment. The 35 uncommitted Codex changes were received as `karma-branch-preservation-20261127.zip` (SHA-256 `fa4669ac35b05568a58c7cb342b01afc1ffb8b4ea1817b0ef9ab88e556c2eb3e`, verified), and the manifest checked out: 35 of 35 file hashes, the Git bundle and the index snapshot. The Codex commit `27261e9` and PR #11's `8fcc637` have the same tree, so the files applied without conflict on `claude/karma-pr11-integration`. The files had Windows line endings (CRLF); they were converted to LF to match the repository.
- Fixes found by the audit and applied: CSP hash in `web/Dockerfile` (the inline script changed); `boot-lang`, `locale-fa` and `boot-watchdog` tests now pin the language (RTL kept for a saved Arabic or Persian profile; a profile with none starts in pt-BR); `ShareWorkout.jsx` uses the renamed `Lime green` key; `report-print.js` and `plan-share.js` moved from the removed `--lime*` to `--brand*` and from lime to the violet palette (a guard test now forbids undefined print variables and lime); pt-BR gets an explicit `Lime green` override, `Verde-limão` (the inherited pt-PT `Verde lima` is not Brazilian usage), and the pt-BR inheritance fingerprint was reviewed and updated to `2daa4b97fcb47af1a2f841f5e700cf62bb24b5de3a1ff07324b711c276cecdd4` (the only inherited entry that left is `Karma green`); USDA energy reads nutrient 1008 before any name match, with kJ-only converted by 4.184.
- Contrast: white on the violet fill measured 3.52:1 (dark) and 4.13:1 (light). The filled-button label for violet is now `#0c0e12` (`frontend/src/index.css`, `ACCENT_INK` in `frontend/src/lib/format.js`); the fill, the logo and the accent are unchanged. Under Increased Contrast the light theme keeps white. Because the label is a per-accent setting, a profile that chose the Purple accent also gets the darker label.
- Limits of the food search are now documented in `docs/NUTRITION-FOOD-SEARCH.md` (shared Open Food Facts spacing, shared USDA hourly budget, per-address limit, kcal rule, live providers unverified).
- Tests run: full frontend 10,258 passed / 0 failed (912 files); API 1,095 (1,092 passed, 0 failed, 3 skipped). The 3 skipped API tests skip themselves when the process is root (a read-only directory is still writable for root); run as an unprivileged user, those two files pass 4 of 4. After the contrast change, 10 files and 134 tests (accent, design review, contrast, Settings accent, brand logo, format) passed; the full suite was not repeated.
- Real-browser checks (Chromium via Playwright, production build): login in three viewports (violet mark, Karma title, `lang=pt-BR`, `dir=ltr`, no page errors); light theme login (dark wordmark, violet mark); boot screen; boot-failure and slow-start screens in pt-BR and English; migration (`accent: brand` kept lime-green, no accent kept classic green `#30d158` with `lang=en`, `sky` + `de` kept); report, workout and plan PDFs (violet, `Karma` footer, no `--lime`, no `openGym`).
- Not run: the Docker container with the new CSP, live USDA and Open Food Facts calls, printouts in pt-BR, inner screens in the light theme, native launcher icon generation, any Android/iOS/Wear/Watch build.
- Open decisions: the remaining lime greens outside printing (share cards, widgets, `card-draw.js`, `share-image.js`); the CLA signature.
- Nothing was committed, pushed or merged, and PR #11 was not touched. The other worktrees and the backup were left intact.

### 2026-11-27 — Login mark and printed identity follow-up

- Rechecked branch and PR state before editing. Local `HEAD` is `27261e93a66e87e456ec82aa25c02a5bbc458874`, branch `codex/karma-audit-visual-validation`, based at `dbb2abd`; local `main` remains at the base. GitHub PR #11 is still open, draft, unmerged, with one commit and 29 files on remote head `8fcc637d87b78fccd8f230591b246190771731a5` before this turn's edits. No new PR was created.
- Inspected the existing PR implementation and confirmed that violet defaults, pt-BR defaults, USDA/OFF lookup, barcode path, direct meal add, personal library prefill, per-100-g nutrient storage, source/barcode provenance, provider cache/rate limits, partial errors and offline/manual fallback are already in this branch. No duplicate nutrition implementation was added.
- Replaced the old green `openGym` wordmark in `frontend/src/components/BrandLogo.jsx` with a Karma wordmark, kept the existing mark geometry and fixed violet brand color independent of per-profile accents, and added CSS for the dark/light wordmark colors and intrinsic mark ratio. Changed the inline boot/loading mark in `frontend/index.html` to violet and made the failed-load text pt-BR when the document language is Portuguese.
- Kept the saved legacy `brand` accent key for compatibility, but renamed its exposed label from “Karma green” to “Lime green” and updated locale packs and its migration expectation.
- The print shell also still output an openGym logo, lime mark and old domain. Changed its masthead to Karma/violet and removed the legacy domain from the printed footer and native footer label. Added assertions for the PDF identity.
- Added a brand/boot regression test and two nutrition UI tests: external result selection with quantity-scaled meal macros/provenance/barcode, and external lookup prefill/save into the personal food library. Source review covered Login, Home, Mobility, Nutrition, Goals and Settings; the existing view behavior was not changed apart from brand rendering.
- Tests: `BrandLogo`, format/accent/language and boot checks passed 38/38. A subsequent serial focused run passed 20 files and 108 tests (including Nutrition UI) but Home.queue could not load `happy-dom`. Another serial run passed 17 files / 86 tests including print identity, brand, Login, Home, Mobility, Nutrition, Goals and theme checks; Settings accent failed to load `happy-dom`, and `format-names` hit `ENOSPC`. One earlier nutrition assertion expected calculated values at the wrong persistence level; it was corrected to assert stored per-100-g values and separately verify scaled macros. No full suite is claimed.
- Disk check after these runs showed only about 28 MB free on C:. The repository and temporary directory were inspected for large recent test artifacts; the only 63 MB temp file did not have an attributable name/source, so it was left untouched. Further testing/building needs disk space without deleting unrelated user data. The `happy-dom` package exists in `node_modules`, but Vite intermittently could not resolve it during these space-constrained runs.
- Browser access remains denied from the prior attempt; no browser route was attempted or bypassed. Therefore the visual review is code/test-level only, not real-browser validation. Live providers were not rechecked; the prior OFF 503 and missing USDA key remain the latest evidence.
- No commit has been created in this turn; all edits remain local and uncommitted. No files in `main` changed; no PR metadata or remote branch changed.
- Next action: recover disk space through an authorized environment cleanup or a roomier checkout, rerun the focused and full tests plus production build, then perform browser visual validation only if the browser/origin permission is granted. Commit and update PR #11 only after that review.

### 2026-11-26 — Initial repository audit

- Inspected GitHub repository metadata, `main`, remote branches, recent commits and PRs #1–#10.
- Confirmed `main` is unprotected in the repository metadata; nevertheless no work will be made directly on it.
- Created local branch `codex/karma-audit-visual-validation` at the latest main commit.
- No application files changed yet. No tests run yet.
- Blocker cleared: the initial task checkout was empty; official Codex-bundled Git/Node/pnpm were located and used to create the local checkout. No external tool installation required.
- Next action: inspect package scripts/runtime, install dependencies as needed, start the real app, and validate the current UI in Edge.

### 2026-11-26 — Validation attempt and visual gate

- Started the API and Vite app from this checkout. Microsoft Edge automation was not approved, and the in-app browser origin request for `http://localhost:8080` was declined. The browser activity was closed without using alternate browser/CDP paths. No real-browser flow has been observed, so visual validation remains blocked.
- Frontend focused suites (nutrition math, UI, color migration and language/state): 71 passed, 0 failed.
- Full frontend run, one worker: 1,269 passed; 10 failed; 860 of 911 test files failed to load/transform. The captured errors report `ENOSPC: no space left on device, write` while Vitest transformed modules. The failed tests also report ENOSPC, so this is not classified as a code regression.
- Latest frontend production build completed after the final nutrition UI edits (689 modules transformed). It emitted existing chunk-size and ineffective-dynamic-import warnings. The app compiles; warnings remain as observations.
- Frontend `pnpm test` cannot run its full script because it calls `npm run check:native-localizations`, and npm is not installed. The localization checker was invoked directly and passed.
- Native localization checker passed: `Native localization resources cover English fallback and Italian.`
- API syntax checks passed. Focused API tests passed 9/9, including food-data normalization, missing nutrient rejection, provider fallback, barcode routing and `/api/config` pt-BR default. The full API suite was attempted earlier and exited nonzero on Windows permission-mode assertions; the precise run was not cleanly summarized, so no full-suite pass is claimed.
- A single live Open Food Facts search returned HTTP 503 (service response was its temporary-unavailable page). The UI/API partial-results path reports source unavailability. USDA remains unverified because no `USDA_API_KEY` was supplied.

### 2026-11-26 — API packaging and contract follow-up

- Added `food-search.js` to `api/Dockerfile`'s root-module copy list so the new route can boot in the production image.
- Documented `GET /api/nutrition/foods/search` in `api/openapi.yaml`, including provider availability, partial results, barcode/name query and per-100 g macros. Updated the config docs to reflect the pt-BR default when `DEFAULT_LANG` is unset.
- Focused API run: 12 passed, 4 failed across the selected files. Food lookup (4/4), config (5/5), route/OpenAPI parity and the root Dockerfile module list passed. Remaining failures are checkout/platform or baseline checks: sparse checkout omissions (`website/`), API Docker test's assertion that traversal reaches `oidc/config.js` and `coach/jobs.js` despite both being present, and the existing OpenAPI password error-code assertion. Full suite had earlier Windows filesystem/permission and sparse-checkout failures; no full API pass is claimed.
- `git diff --check` completed without whitespace errors. Frontend focused 71/71 and production build passed as recorded above; full frontend suite remains unverified due ENOSPC.
- Follow-up regression found and fixed during final review: cached Open Food Facts data no longer displaces a concurrent USDA response. New regression test covers the cache hit; all 5 food-search API tests pass. The combined focused API selection now reports 15 passed / 2 failed; the two failures are the Docker traversal assertion despite present modules and the preexisting password signup error-code spec assertion.
- Browser visual validation remains blocked because the requested local origin/browser automation was denied. No workaround was used. Native default Android/iOS launcher icon generation remains blocked by insufficient C: space, so generated PWA/default web icon and alternate variant assets do not establish native launcher completion.
- No native app build, signing, installation, runtime validation, or publication was performed. Existing IDs and signing settings remain intact. No commit or PR yet.

### 2026-11-26 — Defaults, nutrition lookup and icon source

- Changed new profile accent to violet while retaining legacy green defaults and saved choices. Changed first-install language to pt-BR in boot UI, fresh profile state, auto-language logic and public API config; `DEFAULT_LANG` can still override an instance default. Updated focused regression tests.
- Changed the base icon glyph to purple and default variant palette; regenerated the deterministic PWA and alternate Android/iOS icon resources with `node scripts/app-icons.mjs`. `node scripts/app-icons.mjs --check` reports `app icons up to date`.
- Added `GET /api/nutrition/foods/search`, with server-only USDA key usage, public OFF text/barcode lookup, 8/minute per-client limit, OFF global spacing/cache, and a 900/hour in-process USDA budget. Added normalization and API tests. The UI searches on submit (not every keystroke), adds results to a meal directly, or prefills the editable personal-food form. Provenance/barcodes are persisted with food and meal records; absent fiber is explicitly shown as unavailable. Local food search/manual entry remains available offline.
- Added `docs/NUTRITION-FOOD-SEARCH.md` with setup, provider attribution/licensing, rate-limit and fallback notes; added optional `USDA_API_KEY` to `.env.example` without a value.
- Official `@capacitor/assets@3.0.5` generation was attempted twice. First attempt skipped Sharp install scripts; second allowed them, but Sharp could not copy libvips due to `ENOSPC`, and fallback native compilation had no Python. This left the official Android/iOS default launcher assets unchanged. The full frontend suite later also hit ENOSPC, so further builds/tests need additional C: free space; Python may be needed only if Sharp's prebuilt install cannot complete after space is available.
- No identifiers, signing keys, package IDs, certificates, or release settings were changed.

### 2026-11-29 — Remaining greens in cards and widgets

- Share and recap cards (`card-draw.js`): `BRAND.green` is now `BRAND.violet` (`#bf5af2`). The footer lockup is the violet mark and one "Karma" wordmark (light or dark ink by paper), matching `BrandLogo.jsx`; it no longer draws "open" + "Gym". A card on violet paper still puts the lockup on its dark badge.
- No-accent fallbacks now violet: `share-card.js` palettes, `share-image.js` `currentAccent()`, `widgets.js` snapshot accent, and the colour-input defaults in `ShareWorkout.jsx` and `Settings.jsx`. The share sheet's optional brand swatch is named "Purple" (existing string, no new translation).
- Kept on purpose: the legacy Lime green and Classic green accent presets (`ACCENTS.brand`, `ACCENTS.lime`, `index.css`), the alternative app icons, and semantic greens (success, streak, bands, set tags, seasonal themes).
- Not changed, needs a native build to verify: Android (`styles.xml`, `app_icons.xml`, shortcut drawables, fallbacks `0xFFA3E635` in `RestTimerService`, `RestAlert*`, `WorkoutNotification`, `OpenGymWidgetProvider`, `AccentTheme.COLORS[0]` and its test), iOS (`WidgetViews.swift`, `WidgetPreview.swift`) and Watch (`Theme.swift`, `WidgetState.swift`). These still show lime until the owner decides and a build can run.
- Checks run: 14 related vitest files, 190 tests passed (card-brand new, recap, workout-card, share-card, widgets, wrapped, accent, pt-BR, print-doc, BrandLogo); `check-source-strings --strict` and `check-locales` pass; `git diff --check` clean. Share cards (dark, light, accent, lifts, sticker) rendered in Chromium: no green-hued pixels, lockup legible. Not run: full suites, native builds.
- State of `main` (`96507bed`): `Tests` failed on `frontend` (boot-lang, csp, locale-fa: the issues fixed by `19ec35ec`), `api` and `tests-ok`; `Deploy demo to GitHub Pages` failed because Pages is not enabled for the repository (a repository setting, not code). `Publish Docker images` succeeded.

## Current working tree

- Branch: `claude/karma-pr11-integration`, worktree `work/karma-integration`, three local commits on top of PR #11's head `8fcc637d87b78fccd8f230591b246190771731a5` (base `dbb2abd764e9333a8e6f952549e0cbf38380539c`): `19ec35ec` (the 35 Codex files plus the Claude audit fixes listed in the 2026-11-28 entry) a second commit (regenerated `website/api.html` and this document) and a third (remaining greens in cards and widgets, hash in the delivery report). The branch has no upstream and has not been pushed.
- PR #11: merged into `main` on 2026-11-29 (17:18:29 UTC, `96507bed`); one commit (`Add nutrition search and violet pt-BR defaults`), 29 files, 489 additions and 103 deletions. It was created through the GitHub API from the Codex environment. CI on its head: `gate`, `changes`, `mcp`, `images`, `report` and `cla` succeeded; `frontend`, `api` and `tests-ok` failed (causes in the stage log); the simulator, device archive, UI test, Android, catalogue and routines jobs were skipped by workflow conditions.
- Other worktrees kept for reference, intact: `work/pr11-audit` (PR #11 head plus six uncommitted audit fixes), `work/base-audit` (`dbb2abd`), and the original checkout `opengym-copy` with seven uncommitted local files that overlap PR #11's violet and pt-BR defaults and are deliberately not merged.
- Next steps, each needing the owner's authorization: push the follow-up branch and open a new PR to `main` (PR #11 is closed); a decision on the native lime greens (Android, iOS, Watch); Docker, live-provider and native-build validation.
