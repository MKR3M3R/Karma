# FAQ

Short answers, with a link to the long one.

### What does it cost?

Nothing. openGym is open source under the AGPL: no subscription, no paid tier, no ads. Karma has no
donation page of its own. If you'd like to support the project it was forked from, see
[openGym](https://github.com/DuarteSantos8/openGym).

### Do I need my own server?

No, there are three ways to use it:

- **Try it:** Karma has no online demo yet.
- **Phone only:** the Android app needs no server and no account; everything stays on the phone.
  See [MOBILE.md](MOBILE.md).
- **Your own instance:** `docker compose up` on any machine with Docker gives you sync between
  devices and profiles for friends and family. See [SELF_HOSTING.md](SELF_HOSTING.md).

### Is there an iPhone app?

Not an official one: Karma is not in the App Store and has no TestFlight beta (the openGym app in the
App Store is a different project and does not contain Karma's changes). You can add a self-hosted Karma
to your home screen from Safari (a full PWA that works offline), or build the app onto your own phone
with Xcode; both are in [MOBILE.md](MOBILE.md). The iPhone shell has not been migrated to Karma's
identity yet and is only compiled in CI.

### Is it on Google Play?

No. Karma has no Google Play listing, no signed release and no download page yet. The app does not
check for updates either. Do not install openGym's APKs or Play listing to get Karma: they are another
project and do not contain Karma's changes. Today the way to run Karma on Android is to build the
debug APK yourself or take the one the repository's CI produces (see [MOBILE.md](MOBILE.md)).

### Which watches work?

The code carries four watch designs inherited from openGym. None of them is distributed for Karma: there
is no Karma watch app in any store. The Apple Watch and Wear OS apps follow the phone app's new id
(`io.github.mkr3m3r.karma`) when you build them yourself ([WEAR_OS.md](WEAR_OS.md)); the Garmin app is
postponed and keeps openGym's Connect IQ identity ([GARMIN.md](GARMIN.md)); the Zepp OS link is switched
off, code kept ([ZEPP_OS.md](ZEPP_OS.md)). The phone runs the workout and the watch follows it. The F-Droid build and the offline build
have no watch link.

### Where is my data?

On a self-hosted instance, in the `./data` folder next to `docker-compose.yml`: one JSON file per
profile plus the account list. Back up that folder and you've backed up everything. In the phone app
it's in the app's private storage. In guest mode it's only in that browser. You can export
everything as one file at any time under **Settings → Data & backup**.

### Does the app send anything anywhere?

Your instance has no telemetry and phones home to nobody. The exercise pictures and animations ship
inside the web image, so not even those are downloaded. The AI coach, if an admin turns it on, sends
the training data it needs to the provider you configured; [AI_COACH.md](AI_COACH.md) lists exactly
what. Push notifications go through your browser's push service, as all web push does.

### Was openGym written with AI?

It's developed with [Claude Code](https://claude.com/claude-code), Anthropic's coding agent, and a
large share of the code, tests and docs is drafted that way. The maintainer decides what goes in,
reviews it, and tests every release on a staging instance and on real phones. The longer answer is in
the [README](../README.md#how-opengym-is-built).

### Does the app itself use AI?

Only if you turn it on. The default install calls no AI service. Two optional pieces exist: the
[AI coach](AI_COACH.md) (off until an admin enables it, runs with your own provider key, every
change needs your approval) and the [MCP server](../mcp/README.md), which lets an AI client on your
computer read your history. Neither is needed for anything else in the app.

### My passkey sign-in doesn't work.

Almost always one of two things:

1. You're opening it over plain `http://` on a LAN address. Passkeys only work over HTTPS (or on
   `localhost`). Use guest mode, turn on password sign-in, or put it behind HTTPS.
2. `RP_ID` and `ORIGIN` in `.env` don't match the address in your browser exactly.

[SELF_HOSTING.md](SELF_HOSTING.md#2-understand-the-passkey-requirement-important) explains both, and
its troubleshooting section covers the rarer cases.

### Can I use a password instead of a passkey?

Yes, if the instance allows it: set `PASSWORD_LOGIN=1`. It's off by default. See
[password sign-in](SELF_HOSTING.md#password-sign-in-optional).

### Can several people use one instance?

Yes. Everyone creates their own profile and sees only their own data. You can make signup
invite-only and give yourself an admin dashboard; see
[multiple users](SELF_HOSTING.md#4-multiple-users).

### How do I update?

`git pull && docker compose up -d --build`. Your data is untouched. See
[updating](SELF_HOSTING.md#8-updating).

Then update the app on every device that syncs. A phone still on v1.3.9 or older keeps syncing,
and the server looks after what that phone doesn't know about, but it can't always tell what the
phone has seen. One case it gets wrong on purpose: if the old phone sets something back to exactly
what it was before, after another device changed it, the other device's change wins. Once every
device is updated, nobody has to guess.

### I used openGym. Can I bring my data to Karma?

Yes, with a backup file; nothing moves by itself. Karma has its own app id (`io.github.mkr3m3r.karma`),
so the phone treats it as a different app that installs next to openGym. Export a backup in openGym,
install Karma and import it. API keys, tokens and server pairings are never in a backup: enter them
again. Old backups and plan files stay readable. Step by step:
[MIGRATING_FROM_OPENGYM.md](MIGRATING_FROM_OPENGYM.md).

### I'm moving from another app. Can I bring my history?

FitNotes, Strong and Hevy work out of the box, Apple Health for body weight, and any CSV with a date,
an exercise and something measured. See [DATA_IMPORTS.md](DATA_IMPORTS.md).

### Can I reuse the exercise images in my own project?

No. They are © Aliaksandr Makatserchyk, Gym visual, licensed for use in openGym only and not covered
by openGym's license. Anything outside openGym needs your own licence from
[gymvisual.com](https://gymvisual.com/). Details in [NOTICE.md](../NOTICE.md). The exercise text in
[catalogue/](../catalogue/README.md) is a different story: that's openGym's, and fixes are welcome.

### Where do I ask something that isn't here?

Karma has no chat, discussion board or issue tracker of its own yet, so there is nowhere to point you
to. The guides in this folder ([index](README.md)) are the reference, and changes to them are welcome as
[pull requests](https://github.com/MKR3M3R/Karma/pulls).
