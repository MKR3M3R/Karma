// Zepp OS is switched off in the distributed product (lib/distribution.js): no page, no row, no relay.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { ZEPP_ENABLED } from '../lib/distribution.js'
import { pageVisible } from './settings-pages.js'

describe('Zepp OS is off by default', () => {
  it('the switch is off', () => expect(ZEPP_ENABLED).toBe(false))
  it('its settings page is hidden everywhere, signed in or not', () => {
    for (const ctx of [{ mobile: true, user: null }, { mobile: true, user: { id: 'u' } }, { mobile: false, user: { id: 'u' } }]) {
      expect(pageVisible('zepp', ctx)).toBe(false)
    }
  })
  it('the app does not start the relay while it is off, and the code is still there', () => {
    const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8')
    expect(app).toMatch(/if \(ZEPP_ENABLED\) startWatchRelay/)
    expect(readFileSync(new URL('../lib/watch-relay.js', import.meta.url), 'utf8').length).toBeGreaterThan(1000)
    expect(readFileSync(new URL('../../../watch-zepp/app.js', import.meta.url), 'utf8').length).toBeGreaterThan(0)
  })
})
