// Where Karma lives, and which outside places it does not have yet. Plain data, no imports: the
// screens, the updater and the guard test (distribution.test.js) all read it from here, so a link
// to the project this one was forked from can only be an attribution, never a leftover.
//
// Karma is a fork of openGym (Duarte Santos, AGPL-3.0-or-later). The code keeps that credit; it
// must not make Karma behave as if it were openGym: updating from its releases, sending people to
// its store pages, donation pages or issue tracker, or claiming its web domain.

/** Karma's own repository: source, docs and NOTICE.md. */
export const KARMA_REPO = 'MKR3M3R/Karma'
export const KARMA_URL = `https://github.com/${KARMA_REPO}`
/** The guides in docs/, on the default branch. */
export const KARMA_DOCS = `${KARMA_URL}/blob/main/docs/`

/** The project Karma was forked from: shown as credit only, never as a place to get or send anything. */
export const UPSTREAM = Object.freeze({ name: 'openGym', author: 'Duarte Santos', url: 'https://github.com/DuarteSantos8/openGym' })

/**
 * The GitHub repository whose releases the sideloaded APK updates itself from, "owner/name".
 * null while Karma publishes none: the app then makes no update request at all and says so.
 * Set it only once signed releases exist there (the APK is installed over the old one, so a
 * release signed with another key would be refused by Android).
 */
export const UPDATE_REPO = null

/** Karma's own store pages. None yet, so no "rate the app" rows and no "Get Karma for Garmin" row. */
export const STORE_PAGES = Object.freeze({ googlePlay: null, appStore: null, garmin: null })

/** Karma's own donation pages. None yet, so the Support section is not shown. */
export const DONATION_LINKS = Object.freeze([])

/** The issue form for a wrong exercise. null: the repository has no issue tracker open yet. */
export const EXERCISE_ISSUE_URL = null

/** The page that offers the Android app for download. null: no site of its own yet. */
export const DOWNLOAD_PAGE = null

/**
 * The Zepp OS watch link (watch-zepp/, lib/watch-relay.js, docs/ZEPP_OS.md) is switched off in the
 * distributed product: its watch app and Side Service were published under openGym's identity and
 * are not Karma's to ship yet. The code, the server relay and the history stay, untouched, so it can
 * come back; no screen offers it and the app never starts the relay while this is false.
 */
export const ZEPP_ENABLED = false
