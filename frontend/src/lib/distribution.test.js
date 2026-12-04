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
    expect(D.STORE_PAGES).toEqual({ googlePlay: null, appStore: null })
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
})
