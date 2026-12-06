# Moving from openGym to Karma (backup, install, import)

Karma has its own identity: Android application id and iPhone bundle id `io.github.mkr3m3r.karma`.
To the phone it is a **different app** from openGym (`ch.duartesantos.opengym`, `ch.opengym.app`).
That has two consequences you should know before installing:

- Karma installs **next to** openGym; it never updates it, and nothing moves by itself. Android and
  iOS do not carry app data from one package id or bundle id to another, and Karma does not promise
  or attempt an automatic migration.
- Your data comes over with a **backup file**: export from openGym, install Karma, import. Do it
  while openGym is still installed. Do not uninstall openGym before you have the file somewhere
  outside the app (Files, a sync folder, your computer).

## The procedure

1. **In openGym:** Settings → Data & backup → export a backup. Prefer the `.zip` (it carries custom
   exercise photos and videos); the `.json` holds everything else. If you use a server, your data is
   also on it: skip to step 4 and sign in instead.
2. **Move the file out of the app:** save it to Files / Downloads / your computer, so it survives
   uninstalling.
3. **Install Karma** (a build you made or got from the project; there is no store listing yet).
4. **In Karma:** Settings → Data & backup → import, choose the file. Karma reads backups named
   `opengym-backup-….json|zip` (old) and `karma-backup-….json|zip` (new) alike, and plan files
   (`opengym_plan`). Choose **merge** to keep what Karma already has, or **replace** to start from the file.
5. **Check** your workouts, routines, body weight and measurements, food log and goals, then uninstall
   openGym if you want to.

## What comes over, and what does not

Comes over: workouts and history, routines and plans, custom exercises, meals and foods, goals,
body weight and measurements, mobility, settings and preferences.

Does **not** come over, on purpose: API keys and tokens (the AI coach key, scoped API tokens), the
pairing with a server, and Health/Health Connect permissions. They live in the phone's secure storage
and are never written to an ordinary backup. Enter keys again, pair again with your server (Settings →
Server), and grant the permissions again. Watches pair again too: a watch app of the old id does not
talk to Karma's phone app.

## What Karma does when it imports

- The file is read and checked before anything changes; rows no screen can read are dropped and the
  rest is kept. A file that is not a backup is refused and **your data is left as it was**.
- Importing the same file twice does not duplicate workouts, routines or weights (records are matched by id).
- Old formats are never dropped: both backup name prefixes, the `opengym-backup.json` entry inside an old
  zip, and `opengym_plan` plan files stay readable.

These guarantees are tested (`frontend/src/store/useStore.migration-backup.test.jsx` and the existing
import tests) in a simulated environment. They have **not** been run on a phone by this change.

## Links and NFC stickers

New links and stickers use `karma://`. Old `opengym://` links and old `https://opengym.ch/nfc` stickers
are still understood, locally, with no request to any website. Karma writes NFC stickers on Android
only; writing is off on iPhone for now (reading is unchanged). The old web links (`opengym.ch/r`) no
longer open the app by themselves: share a plan **file** instead (Plan → Export plan file).

## Automatic backup folder and cloud copies

The automatic backup folder is now `Documents/Karma/` (it was `Documents/openGym/`): choose it again in
Settings if you use auto-backup. Old copies in an old folder are yours to keep or move. WebDAV backups
write `karma-backup-…` and list the old `opengym-backup-…` files too.
