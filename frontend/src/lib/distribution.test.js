// Karma is a fork of openGym. These keep the fork's links its own: nothing in the app may send
// people to the original project's releases, stores, donation pages, issue tracker or domain,
// except the credit line, and the places that are not Karma's yet stay switched off.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as D from './distribution.js'

const SRC = new URL('..', import.meta.url).pathname
const files = []
;(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) { if (n !== 'locales' && n !== 'node_modules') walk(p) } else if (/\.(js|jsx)$/.test(n) && !/\.test\.jsx?$/.test(n)) files.push(p)
  }
})(SRC)

describe('Karma and its upstream', () => {
  it('points the source, docs and notice at Karma\'s own repository', () => {
    expect(D.KARMA_URL).toBe('https://github.com/MKR3M3R/Karma')
    expect(D.KARMA_DOCS).toBe('https://github.com/MKR3M3R/Karma/blob/main/docs/')
  })

  it('keeps the credit to openGym and its author, and only as a credit', () => {
    expect(D.UPSTREAM).toMatchObject({ name: 'openGym', author: 'Duarte Santos', url: 'https://github.com/DuarteSantos8/openGym' })
  })

  it('has no release, store, donation, issue or download destination yet', () => {
    expect(D.UPDATE_REPO).toBeNull()
    expect(D.STORE_PAGES).toEqual({ googlePlay: null, appStore: null, garmin: null })
    expect(D.DONATION_LINKS).toEqual([])
    expect(D.EXERCISE_ISSUE_URL).toBeNull()
    expect(D.DOWNLOAD_PAGE).toBeNull()
  })

  it('names the upstream owner only in distribution.js', () => {
    const offenders = files.filter(f => !f.endsWith('/lib/distribution.js') && /DuarteSantos8/.test(readFileSync(f, 'utf8')))
    expect(offenders.map(f => f.replace(SRC, 'src/'))).toEqual([])
  })

  it('opens no upstream store, donation or download page from the code', () => {
    const bad = /buymeacoffee\.com|ko-fi\.com\/opengym|apps\.apple\.com\/app\/id6822275400|id=ch\.duartesantos\.opengym|opengym\.ch\/#download|gitlab\.com\/DuarteSantos8/
    const offenders = files.filter(f => bad.test(readFileSync(f, 'utf8')))
    expect(offenders.map(f => f.replace(SRC, 'src/'))).toEqual([])
  })

  // The places a visitor reads about the project: the README, the guides, the site, the repository's own
  // GitHub settings. CHANGELOG.md (history of the original), lock files (third-party packages) and the
  // brand and privacy pages of openGym's own site (its legal and trademark text) are not checked.
  it('has no funding link of the original author in the README, docs, site or GitHub settings', () => {
    const root = new URL('../../../', import.meta.url).pathname
    const bad = /buymeacoffee\.com|ko-fi\.com|github\.com\/sponsors\/DuarteSantos8|store\.elfhosted\.com|liberapay|patreon\.com|discord\.gg\/e62jY6fwVb/
    const found = []
    const scan = p => {
      const full = join(root, p)
      if (statSync(full).isDirectory()) { for (const n of readdirSync(full)) scan(join(p, n)); return }
      if (!/\.(md|html|yml|yaml|js|mjs|txt|svg)$/.test(p) || /package-lock|brand\.html|privacy\.html|styles\.css/.test(p)) return
      if (bad.test(readFileSync(full, 'utf8'))) found.push(p)
    }
    for (const p of ['README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'docs', 'website', '.github', '.gitlab', 'assets/readme', 'scripts/site', 'scripts/build-api-docs.mjs']) if (existsSync(join(root, p))) scan(p)
    expect(found).toEqual([])
    expect(existsSync(join(root, '.github/FUNDING.yml'))).toBe(false)
  })

  it('shows no star count, star history or popularity badge of the original repository', () => {
    const root = new URL('../../../', import.meta.url).pathname
    const readme = readFileSync(join(root, 'README.md'), 'utf8')
    expect(readme).not.toMatch(/star-history|img\.shields\.io\/github\/stars|stargazers/i)
    expect(readme).not.toMatch(/shields\.io\/github\/[a-z-]+\/DuarteSantos8/)
    expect(readFileSync(join(root, 'website/site.js'), 'utf8')).toContain("api.github.com/repos/MKR3M3R/Karma'")
    expect(readFileSync(join(root, 'website/index.html'), 'utf8')).not.toMatch(/data-gh="stars"[^\n]*DuarteSantos8/)
  })

  // Step 3 (independence): where a person is sent to download, update, report or run Karma.
  describe('independence from the original project\'s infrastructure', () => {
    const root = new URL('../../../', import.meta.url).pathname
    const read = p => readFileSync(join(root, p), 'utf8')
    const walk = (p, out = []) => {
      const full = join(root, p)
      if (!existsSync(full)) return out
      if (statSync(full).isDirectory()) { for (const n of readdirSync(full)) walk(join(p, n), out); return out }
      out.push(p)
      return out
    }

    it('has no mirror, CLA or analytics-of-the-author workflow, and the publishing ones are off by default', () => {
      for (const f of ['mirror.yml', 'cla.yml', 'cla-issue.yml']) expect(existsSync(join(root, '.github/workflows', f))).toBe(false)
      expect(existsSync(join(root, 'CLA.md'))).toBe(false)
      expect(read('.github/workflows/docker-publish.yml')).toContain("vars.KARMA_PUBLISH_IMAGES == 'true'")
      expect(read('.github/workflows/docker-publish.yml')).not.toMatch(/opengym-\$\{\{/)
      const pages = read('.github/workflows/pages.yml')
      expect(pages).toContain("vars.KARMA_PAGES_ENABLED == 'true'")
      expect(pages).not.toMatch(/^\s+push:/m)
      expect(read('.gitlab-ci.yml')).toContain('$KARMA_GITLAB_CI != "true"')
    })

    it('pulls no openGym image in compose, Helm or Kubernetes', () => {
      const files = ['docker-compose.yml', ...walk('helm'), ...walk('kubernetes')]
      const offenders = files.filter(f => /(image|repository):.*(duartesantos8|opengym-(api|web|mcp))/i.test(read(f)))
      expect(offenders).toEqual([])
    })

    it('lists no download, store, release or update destination of openGym in the docs, the site or the policies', () => {
      const bad = /apps\.apple\.com\/app\/id6822275400|play\.google\.com\/(store|apps)|apps\.garmin\.com\/apps|testflight\.apple\.com|DuarteSantos8\/openGym\/releases|opengym\.ch\/(demo|#download)|groups\.google\.com\/g\/opengym|DuarteSantos8\/openGym\/security|stats\.duarte-santos\.ch/
      const found = []
      for (const p of ['README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'docs', 'website/index.html', 'website/about.html', 'website/docs.html', 'website/brand.html', 'website/privacy.html', 'website/api.html', 'website/site.js', 'scripts/site', 'scripts/build-api-docs.mjs', 'api/openapi.yaml']) {
        for (const f of walk(p)) {
          if (!/\.(md|html|js|mjs|yaml|yml)$/.test(f) || /IMPLEMENTATION_PROGRESS|IDENTITY_INVENTORY|\/dev\//.test(f)) continue
          if (bad.test(read(f))) found.push(f)
        }
      }
      expect(found).toEqual([])
    })

    it('has a site that claims no domain, loads no analytics and never offers a download', () => {
      for (const f of ['index', 'about', 'docs', 'brand', 'privacy', 'api']) {
        const html = read(`website/${f}.html`)
        expect(html, f).toContain('content="noindex,nofollow"')
        expect(html, f).not.toMatch(/<script[^>]+src="https?:|mailto:/)
        expect(html, f).not.toMatch(/opengym\.ch|duarte-santos\.ch|href="\/#download"/)
      }
      expect(read('website/robots.txt')).toContain('Disallow: /')
    })

    it('offers no "Get Karma for Garmin" row until Karma has a listing', () => {
      expect(D.STORE_PAGES.garmin).toBeNull()
    })
  })
  it('the app and the API never name the openGym domain in code, except to read links and stickers it wrote before Karma', () => {
    // Reading an old link is local: no request is made to it. Only these files may name the host.
    const READS_LEGACY = new Set(['lib/nfc-tags.js', 'lib/routine-link.js', 'lib/scan-route.js'])
    const apiDir = new URL('../../../api', import.meta.url).pathname
    const all = [...files]
    ;(function walk(d) {
      for (const n of readdirSync(d)) {
        const p = join(d, n)
        if (statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== 'test') walk(p) } else if (/\.js$/.test(n) && !/\.test\.js$/.test(n)) all.push(p)
      }
    })(apiDir)
    const offenders = []
    for (const f of all) {
      const rel = f.startsWith(SRC) ? f.slice(SRC.length) : f
      if (READS_LEGACY.has(rel)) continue
      const code = readFileSync(f, 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
      if (/opengym\.ch/i.test(code)) offenders.push(rel)
    }
    expect(offenders).toEqual([])
  })
})
