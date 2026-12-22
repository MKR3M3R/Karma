// The shared printout shell (lib/print-doc.js).
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { esc, paperFor, pageNumberContent, printShell, printOptions, probeMarks, LOGO_SVG, PRINT_CSS } from './print-doc.js'
import { _setLangState } from './i18n-core.js'

afterEach(() => _setLangState('en', {}, null, null))

describe('print-doc', () => {
  it('escapes what it prints', () => {
    expect(esc('<b>"A&B"</b>')).toBe('&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;')
  })

  it('starts the print sheet on Letter where people use it, A4 everywhere else', () => {
    expect(paperFor('en-US')).toBe('letter')
    expect(paperFor('es_MX')).toBe('letter')
    expect(paperFor('en-GB')).toBe('a4')
    expect(paperFor('de')).toBe('a4')
    expect(paperFor('')).toBe('a4')
  })

  it('builds the page-number line from the translation, numbers anywhere in it', () => {
    expect(pageNumberContent()).toBe('"Page " counter(page) " of " counter(pages)')
    _setLangState('ko', { 'Page {0} of {1}': '{1}쪽 중 {0}쪽' }, null, null)
    expect(pageNumberContent()).toBe('counter(pages) "쪽 중 " counter(page) "쪽"')
    _setLangState('de', { 'Page {0} of {1}': 'Seite "{0}" \\ {1}' }, null, null)
    expect(pageNumberContent()).toBe('"Seite \\"" counter(page) "\\" \\\\ " counter(pages)')
  })

  it('a page: logo, title, facts, owner and date, right to left in Arabic', () => {
    const html = printShell({ title: 'Leg <day>', kicker: 'Routine', facts: ['3 exercises', '', 'x'], owner: 'Ana', date: '2026-10-15', body: '<p>b</p>' })
    expect(html).toContain(LOGO_SVG)
    expect(LOGO_SVG).toContain('fill="#bf5af2"')
    expect(html).toContain('<span>Karma</span>')
    expect(html).not.toContain('opengym.ch')
    expect(html).not.toContain('>open<span class="g">Gym</span>')
    expect(printOptions().footer.left).toBe('Karma')
    expect(html).toContain('<title>Leg &lt;day&gt;</title>')
    expect(html).toContain('<div class="facts">3 exercises<span class="dot">·</span>x</div>')
    expect(html).toContain('<b>Ana</b>')
    expect(html).toContain('dir="ltr"')
    _setLangState('ar', {}, null, null)
    expect(printShell({ title: 't', body: '' })).toContain('dir="rtl"')
  })

  it('probe marks only when asked', () => {
    expect(probeMarks(false).s('a')).toBe('')
    expect(probeMarks(true).s('a b')).toBe('<i class="probe">~s:a_b~</i>')
  })
})

// report-print.js and plan-share.js add their own CSS on top of PRINT_CSS and read its custom
// properties. A property renamed in one place and not the other leaves their rules invalid and the
// accents silently gone (the --lime to --brand rename did exactly that).
describe('printout stylesheets', () => {
  const defined = new Set([...PRINT_CSS.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]))
  for (const file of ['report-print.js', 'plan-share.js']) {
    it(`${file} only uses custom properties that the print shell defines`, () => {
      const src = readFileSync(new URL('./' + file, import.meta.url), 'utf8')
      const used = [...src.matchAll(/var\((--[\w-]+)/g)].map(m => m[1])
      expect(used.length).toBeGreaterThan(0)
      expect(used.filter(v => !defined.has(v))).toEqual([])
    })
    it(`${file} carries no lime green`, () => {
      const src = readFileSync(new URL('./' + file, import.meta.url), 'utf8')
      expect(src).not.toMatch(/--lime|#a3e635|#84cc16|#4d7c0f|#3f6212|#e2f5bd|#bfe57a|#d3eba4/i)
    })
  }
})
