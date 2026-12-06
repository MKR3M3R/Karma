# Technical identity inventory (inherited from openGym)

Karma is a fork of openGym (Duarte Santos, AGPL-3.0-or-later) and still carries openGym's technical
identifiers. This file lists them, says what depends on each, and proposes how to move to Karma's own
identity. Step 6 migrated the identifiers listed in section 0; the tables from section 1 on are the
**original inventory** (what each identifier was and what depends on it), kept as the record of the
change. The decisions it needed were the owner's and are in section 0.

Credit and licence text that names openGym or Duarte Santos (README, NOTICE.md, LICENSE, source
headers, the About line in Settings) is attribution, not identity, and stays.

## 0. Status after the migration (step 6)

| Identifier | Was | Now |
|---|---|---|
| Android applicationId, Capacitor appId, iOS bundle id | `ch.duartesantos.opengym` / `ch.opengym.app` | `io.github.mkr3m3r.karma` (debug `.test`, offline `.offline`, offline debug `.offline.test`) |
| Wear OS applicationId | the phone's old id | the phone's new id (the Data Layer needs equal ids and keys) |
| iOS App Group | `group.ch.opengym.app` | `group.io.github.mkr3m3r.karma` (5 entitlement files, `Info.plist`, Swift, `ios/ci`) |
| iOS background task, Keychain service default | `ch.opengym.app.*` | `io.github.mkr3m3r.karma.*` |
| URL scheme | `opengym://` | `karma://` written; `opengym://` still read (Android filter, `Info.plist`, `lib/*-link*.js`, OIDC return) |
| `https://opengym.ch/nfc` stickers | opened the app, hosted page | still read **locally, no request** (one NDEF filter kept on Android) |
| Android App Links (`autoVerify`), `assetlinks.json` | opengym.ch | **removed** |
| iOS Universal Links, apple-app-site-association | `applinks:opengym.ch` | **removed** |
| Auto-backup folder / names | `Documents/openGym/opengym-backup-*` | `Documents/Karma/karma-backup-*`; both name prefixes read |
| Backup zip entry, WebDAV index | `opengym-backup.json`, `opengym-backups.json` | `karma-backup.json`, `karma-backups.json`; legacy ones read |
| iOS NFC writing | on | **off** (`IOS_WRITE_ENABLED`); reading kept |
| Release artifacts | `openGym-<ver>.apk`, `.aab` | `Karma-<ver>.apk`, `Karma-<ver>.aab`; `QUALITY_ROOT` has no default |

**Kept on purpose:** Java/Kotlin namespaces `ch.duartesantos.opengym` and `…wear` (invisible to the system and
to users); `versionCode 46` / `versionName 1.4.5` (no technical reason to change them: a new package id starts its own
version history); Data Layer paths `/opengym/…`; plan format `opengym_plan`; Health Connect/Apple Health
origin recognition of the old ids (`OWN_ORIGIN`, `HealthReadCore.ownPrefixes`) so records the old app wrote stay
recognised; broadcast action strings under the old namespace (internal).

**Not migrated, deliberately:** Garmin (Connect IQ app id, store id, `opengym-ciq` scheme: postponed, not distributed);
Zepp OS (switched off, `ZEPP_ENABLED`, code kept).

**Consequence:** the new ids make Karma a separate app. No data moves between packages or bundle ids
by itself: export → install → import ([MIGRATING_FROM_OPENGYM.md](MIGRATING_FROM_OPENGYM.md)).

**Not verified on a device:** every item above was checked by unit tests, file checks and the CI debug
build, not on a phone, watch or sticker. Deep links, NFC, widgets, Health Connect and the Wear Data
Layer have not been run on hardware with the new id; the iOS project has not been compiled by this change
(only `ios.yml` on a Mac runner can).

## 1. Inventory (the original, before step 6)

### Android (phone)

| Identifier | Where | Value | What depends on it |
|---|---|---|---|
| `applicationId` | `frontend/android/app/build.gradle` (`defaultConfig`) | `ch.duartesantos.opengym` | Android's identity of the app: updates, signing continuity, data directory, Keystore keys, Health Connect grants, notification channels, widgets, Wear OS link |
| debug suffix | same file, `sideloadDebug` | `ch.duartesantos.opengym.test` | The debug APK CI builds installs as this id, next to a real openGym |
| offline suffix | same file, `offline` flavour | `ch.duartesantos.opengym.offline` | The no-network build |
| `namespace` and Java package | same file, `frontend/android/app/src/**/java/ch/duartesantos/opengym/` | `ch.duartesantos.opengym` | Source layout only; can be renamed independently of the applicationId |
| Capacitor `appId` | `frontend/capacitor.config.json` | `ch.duartesantos.opengym` (appName is already `Karma`) | Must equal the applicationId |
| `versionCode` / `versionName` | `app/build.gradle` | 46 / 1.4.5 | Upgrade ordering; also read by the Wear build and `scripts/ci/release-check.mjs` |
| Signing | `scripts/android/build-release.sh`, `.gitlab-ci.yml` (disabled) | release keystore on the original maintainer's machine | Karma has no release key. The CI debug APK uses the debug key |

### Links that open the app

| Mechanism | Where | Value |
|---|---|---|
| Custom scheme | `AndroidManifest.xml`, `ios/App/App/Info.plist` | `opengym://` (nfc, r, oidc, openrouter and widget links) |
| Android App Links | `AndroidManifest.xml` | `https://opengym.ch` with paths `/nfc`, `/r`, `/r/`, `/routines/*/` (`autoVerify`) |
| Android NFC filter | `AndroidManifest.xml` | `NDEF_DISCOVERED` for `https://opengym.ch/nfc` |
| Asset links | `website/.well-known/assetlinks.json` | package `ch.duartesantos.opengym` plus the original release key's SHA-256 |
| iOS Universal Links | `ios/App/App/App.entitlements`, `website/.well-known/apple-app-site-association` | `applinks:opengym.ch` |
| OIDC return | `api/oidc/`, `frontend/src/lib/oidc-app.js` | `opengym://oidc` (the API requires exactly this return value) |
| OpenRouter sign-in bridge | `frontend/src/lib/openrouter-signin.js`, `api/coach/core/openrouter-oauth.js` | goes through `https://opengym.ch/openrouter/` and back to `opengym://openrouter` |
| Share links | `frontend/src/lib/routine-link.js` (`LINK_BASE`), `nfc-tags.js` (`TAG_HOST`), `card-draw.js` (`SITE`) | `https://opengym.ch/r#...`, `https://opengym.ch/nfc?...`, `opengym.ch` printed on share cards |
| Routine library | `frontend/src/lib/routine-library.js`, `api/coach/core/routine-library.js` | default index `https://opengym.ch/routines/index.json`, fetched by the app (or by the API) unless an admin sets another address |
| Gym lookup User-Agent | `frontend/src/lib/gym-places.js` | `openGym/<version> (gym reminder; +https://opengym.ch)` |

The domain `opengym.ch` belongs to the original project. Karma controls none of these destinations:
what the share links, the OpenRouter bridge and the routine library return is decided by someone else,
and the app contacts that domain for the library and for the OpenRouter sign-in. Every one of these is
a decision of the owner (section 3), not a text fix.

### iPhone, Apple Watch and widgets

| Identifier | Where | Value |
|---|---|---|
| Bundle id | `ios/App/App.xcodeproj/project.pbxproj` | `ch.opengym.app` (+ `.widgets`, `.watchkitapp`, `.nudge-check`, `.garmin`) |
| App group | `App.entitlements`, `Info.plist` | `group.ch.opengym.app` |
| URL schemes | `Info.plist` | `opengym`, `opengym-ciq` |
| Associated domain | `App.entitlements` | `applinks:opengym.ch` |
| Store | none for Karma | the App Store app `id6822275400` is openGym's |

The iOS shell is only compiled in CI (`ios.yml`). It has not been renamed to Karma's identity.

### Wear OS, Garmin, Zepp

| Target | Identifier | Notes |
|---|---|---|
| Wear OS | `frontend/android/wear/build.gradle`: `applicationId "ch.duartesantos.opengym"`, namespace `...opengym.wear` | The Data Layer only pairs watch and phone apps with the **same** applicationId, so the watch id always follows the phone's |
| Garmin watch app | `frontend/garmin/manifest.xml`: app id `3c533c63754d40189c000ad529e400b9`; store id `62e66310-66de-4bdd-8e40-5d2c0d853a08` in `GarminLink.java` / `GarminLink.swift` | Both belong to openGym's Connect IQ listing. Karma's UI no longer offers the store row (`STORE_PAGES.garmin` is null). The app id is how phone and watch find each other |
| Zepp (Amazfit) | `watch-zepp/` | package and strings still say openGym; no Karma build |

### Server, containers and deployment

| Item | State after this step |
|---|---|
| `docker-compose.yml` | project `karma`, images `karma-api:local`, `karma-web:local`, `karma-mcp:local`, built from source, no pull |
| Helm and `kubernetes/` | images `karma-api` / `karma-web` (no registry; build and push your own). Kubernetes object names, the PVC `opengym-data` and the chart name are still `opengym` |
| Nix (`contrib/nix/`) | package, service, user and path names are still `opengym` |
| API and MCP environment variables | `OPENGYM_API_URL`, `OPENGYM_DATA`, `OPENGYM_UID` and similar are part of the self-hosting contract and unchanged |
| Passkeys | bound to the server's `RP_ID` (the operator's domain), not to the app id |

## 2. What a change of `applicationId` breaks

Android treats a new applicationId as a different app. After the change:

- **Installed copies are not updated.** The new app installs next to the old one. An update through the
  old id is impossible, and a Karma build signed with a different key but the **same** id as an openGym
  install is refused outright (package conflict), which is the situation any Karma release signed with
  Karma's own key would meet on a phone that has openGym.
- **Local data does not follow.** The WebView storage, the file mirror, the Android Keystore entries
  (pairing token, Coach API key) and the app's own database live in the old app's private storage. The new
  app starts empty and has to be paired again.
- **Permissions start from zero**: notifications, Health Connect, exact alarms, NFC and widgets.
- **The Wear OS app breaks** until it ships with the same new id, and the watch app has to be reinstalled.
- **App Links stop verifying** for the old package: `assetlinks.json` names the package and key.
- **Server data is untouched.** Profiles, state and passkeys live on the server, keyed by the user and the
  server's `RP_ID`, not by the Android app.

The same holds on iOS for the bundle id, the app group (shared widget and watch data) and the associated
domain.

## 3. Recommended strategy

The cheapest moment to change the identity is **before** Karma's first public release, while the only
installs are the owner's own debug builds (`...opengym.test`). Nothing has been released, so nobody needs
an upgrade path. After a release, every step below costs real users data or a manual migration.

1. **Decide the new ids (owner).** An Android applicationId, an iOS bundle id and app group, a URL
   scheme (`karma://` is natural) and, only if the owner gets a domain, the host for App Links. This
   file does not suggest a domain or a reverse-DNS prefix: they have to be ones the owner controls.
   Until the owner has a domain, drop the App Links, the NFC https filter, the associated domain and
   the share-link host, and keep only the custom scheme.
2. **Separate the generic from the identity (reversible, can be done earlier).** Move every hard-coded
   `opengym://`, `opengym.ch`, package name, URL and store id into one place per platform (the web side
   already has `frontend/src/lib/distribution.js`). Make the routine library, the OpenRouter bridge and the
   share links off by default for Karma until Karma hosts them, so the app makes no request to
   `opengym.ch`. This changes behaviour, so it needs the owner's go-ahead.
3. **Switch the identity in one commit, before any release.** Android applicationId and Capacitor `appId`
   together (and the Wear applicationId, `assetlinks.json`, the Java package if wanted), then iOS bundle
   ids, app group and entitlements together, the Garmin and Zepp ids only if those watches are kept. Reset
   `versionCode` only if no build with a higher one was ever distributed.
4. **Accept the legacy scheme for one transition**, only if a build with the old identity was ever
   distributed: register `karma://` as the primary scheme and keep `opengym://` handled in the app code
   but no longer claimed by default in the manifest, so a phone with both apps is not asked which one to
   open. Links already printed (NFC stickers, shared routines) keep pointing at `opengym.ch`, which Karma
   does not control, so they cannot be redirected from here.
5. **If installs already exist** (a release happened under the old id): ship a last release under the old
   id that exports a backup and says where the new app is; the new app imports that backup (the export and
   import already exist, so does WebDAV backup) and is re-paired with its server. Do not reuse the old id
   with a different signing key. Keep that release available until the old id's users have moved.
6. **Signing.** Create Karma's own release keystore before the first release and keep it outside the
   repository. A key lost after publishing cannot be replaced for existing installs.
7. **Compatibility between versions.** The backup file and the server state format are independent of the
   app id, so a Karma app and an old one can read the same backups and talk to the same server during the
   transition. Add a test that the backup written by the old identity imports in the new one.
8. **Updates.** Set `UPDATE_REPO` in `distribution.js` only when signed releases exist in Karma's own
   repository and are signed with the key of step 6. Until then the updater stays disabled.

## 4. Decisions needed from the owner

1. The new Android applicationId, iOS bundle id and app group, and the URL scheme.
2. Whether Karma will have a domain. If not, whether to drop App Links, NFC https links and the
   `opengym.ch` share links.
3. Whether the app may keep contacting `opengym.ch` (routine library, OpenRouter bridge) or should stop
   until Karma hosts its own.
4. Whether to keep the Wear OS, Garmin and Zepp watch apps, which carry openGym's ids and, for Garmin, a
   store listing that is openGym's.
5. When to migrate (before the first release is the cheap moment) and whether any build under the old
   identity has been given to other people.
