# Karma website (placeholder, not published)

Karma has no public website yet. This folder holds the structure for one, and nothing in it is
deployed from this repository: no workflow publishes it, no domain is configured, and every page
carries `noindex` and `robots.txt` disallows everything. Do not point a domain at it as it is.

What is here:

- `index.html`, `about.html`, `docs.html`, `brand.html`, `privacy.html`: short pages that say what
  Karma is and mark what is still pending (downloads, support, a brand kit, a privacy policy). They
  invent no domain, e-mail address, social account or support channel. Fill them in when those exist.
- `api.html`: the API reference, generated from `../api/openapi.yaml` by `node scripts/build-api-docs.mjs`
  (`--check` in CI). Do not edit it by hand.
- `styles.css`, `ref.css`, `site.js`: the page styles and behaviour (contents drawer, scrollspy and the
  public star and fork counts from the GitHub API for `MKR3M3R/Karma`). No analytics and no third-party
  scripts.
- The shared header, drawer and footer are applied by `node scripts/site/apply-template.mjs`
  (`--check` in CI).

Inherited from openGym and kept only because the app and its tests still reference them (see
`docs/IDENTITY_INVENTORY.md`): `r/`, `nfc/`, `openrouter/`, `routines/` and `.well-known/`. They are the
companion pages for the `opengym.ch` domain that the app's share links, NFC stickers, OpenRouter sign-in
and routine library currently point to. They still carry openGym's name and belong to the technical
identity migration, not to a Karma site. They are not part of any deployment from here.

Credit: the site code derives from the openGym project website by Duarte Santos (AGPL-3.0-or-later).
