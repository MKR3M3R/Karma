import React from 'react'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import BrandLogo, { BrandMark } from './BrandLogo.jsx'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const boot = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')

describe('Karma brand identity', () => {
  it('renders the Karma wordmark with the proportional violet mark', () => {
    const lockup = renderToStaticMarkup(<BrandLogo size={36} />)
    const mark = renderToStaticMarkup(<BrandMark height={28} />)
    expect(lockup).toContain('Karma')
    expect(lockup).not.toContain('openGym')
    expect(lockup).toContain('viewBox="80 169 352 174"')
    expect(lockup).toContain('font-size:36px')
    expect(mark).toContain('fill="#bf5af2"')
    expect(mark).toContain('height="28"')
  })

  it('keeps the lockup violet across themes and the inline boot mark matches it', () => {
    expect(css).toContain('.brand-lockup-mark{display:block;height:1.07em;width:calc(1.07em * 352 / 174);flex:none;fill:#bf5af2}')
    expect(css).toContain(':root[data-theme="light"] .brand-lockup-name{color:#12151b}')
    expect(boot).toContain('<g class="db" fill="#bf5af2">')
    expect(boot).toContain("'Recarregar'")
    expect(boot).not.toContain('#a3e635')
  })
})
