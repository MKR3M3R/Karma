// How the phone apps are opened by a link, after the move to Karma's own identity: custom schemes
// and NFC only, no web domain. Karma has no domain to host assetlinks.json or an
// apple-app-site-association, so nothing may depend on one (Android autoVerify, iOS
// associated-domains). Old opengym:// links and old opengym.ch NFC stickers are still understood,
// locally, without a request (lib/nfc-tags.js, lib/routine-link.js).
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

const at = p => new URL(p, import.meta.url)
const manifest = readFileSync(at('../../android/app/src/main/AndroidManifest.xml'), 'utf8')
const filters = [...manifest.matchAll(/<intent-filter[^>]*>([\s\S]*?)<\/intent-filter>/g)].map(m => m[0])

describe('Android', () => {
  it('has no verified web link (no autoVerify, no https filter for a host of ours but the old stickers)', () => {
    expect(manifest).not.toMatch(/autoVerify="true"/)
    for (const f of filters) {
      if (!/android:scheme="https"/.test(f)) continue
      // The one https filter left is the NDEF one, for stickers written by the old app.
      expect(f).toMatch(/android.nfc.action.NDEF_DISCOVERED/)
      expect(f).toMatch(/android:pathPrefix="\/nfc"/)
    }
  })
  it('opens karma:// and the old opengym:// from a link, and karma://nfc from a sticker', () => {
    const view = filters.find(f => /android.intent.action.VIEW/.test(f) && /android:scheme="karma"/.test(f))
    expect(view).toBeTruthy()
    expect(view).toMatch(/android:scheme="opengym"/)
    expect(filters.some(f => /NDEF_DISCOVERED/.test(f) && /android:scheme="karma"/.test(f) && /android:host="nfc"/.test(f))).toBe(true)
  })
  it('has no domain verification file left to serve', () => {
    expect(existsSync(at('../../../website/.well-known/assetlinks.json'))).toBe(false)
  })
})

describe('iPhone', () => {
  const ent = readFileSync(at('../../ios/App/App/App.entitlements'), 'utf8')
  const plist = readFileSync(at('../../ios/App/App/Info.plist'), 'utf8')
  it('has no associated domain', () => {
    expect(ent).not.toMatch(/associated-domains/)
    expect(ent).not.toMatch(/applinks:/)
    expect(existsSync(at('../../../website/.well-known/apple-app-site-association'))).toBe(false)
  })
  it('registers karma:// and keeps opengym:// for old links', () => {
    expect(plist).toMatch(/<string>karma<\/string>/)
    expect(plist).toMatch(/<string>opengym<\/string>/)
  })
})
