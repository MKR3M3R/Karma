// @vitest-environment happy-dom
// The iPhone UI tests (ios/App/AppUITests) look for the app's English labels, and a new profile
// now starts in pt-BR. They launch the app with `-OpenGymUITestLang en`, and MainViewController
// turns that into the language this device last saw as the instance default (the same input an
// instance's DEFAULT_LANG gives a profile that never picked one). These tests hold both ends:
// the Swift sources say the same things, and the page reacts to that input the way the tests need,
// without touching the product default.
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('./api.js', () => ({ api: vi.fn(), setRemoteAuth: vi.fn() }))
vi.mock('../store/useUI.js', () => ({ useUI: { getState: () => ({ toast: vi.fn() }) } }))

import { effectiveLang } from './default-lang.js'
import { freshState } from '../store/useStore.js'

const read = p => readFileSync(new URL('../../ios/App/' + p, import.meta.url), 'utf8')
const KEY = 'gym_default_lang'

describe('the UI tests start the app in English', () => {
  const main = read('App/MainViewController.swift')
  const tests = read('AppUITests/OpenGymUITests.swift')

  it('the app reads the argument the tests pass, and writes the key the page reads', () => {
    expect(main).toContain('static let uiTestLangArgument = "-OpenGymUITestLang"')
    expect(tests).toContain('app.launchArguments = ["-OpenGymUITestLang", "en"]')
    expect(main).toContain("localStorage.setItem('gym_default_lang'")
  })
  it('only the argument turns it on, and the tag is checked before it reaches the script', () => {
    expect(main).toContain('guard let i = arguments.firstIndex(of: uiTestLangArgument), i + 1 < arguments.count else { return nil }')
    expect(main).toContain('^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
    expect(main).toContain('if let script = MainViewController.uiTestLangScript(arguments: ProcessInfo.processInfo.arguments)')
  })
  it('the pending-notification test adds its argument instead of replacing the language one', () => {
    expect(tests).toContain('app.launchArguments += ["-OpenGymUITestPending"]')
    expect(tests).not.toContain('app.launchArguments = ["-OpenGymUITestPending"]')
  })
})

describe('what the page does with that input', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  it('a new profile is shown in English when the device was told "en"', () => {
    localStorage.setItem(KEY, 'en')
    const S = freshState()
    expect(S.lang).toBe('pt-BR')       // what is stored is still the product default
    expect(effectiveLang(S, null, ['pt-BR'])).toBe('en')
  })
  it('without the argument a new profile stays in pt-BR', () => {
    expect(effectiveLang(freshState(), null, ['en-US'])).toBe('pt-BR')
  })
  it('a language somebody picked is not overridden', () => {
    localStorage.setItem(KEY, 'en')
    expect(effectiveLang({ ...freshState(), lang: 'de', langAuto: false }, null, ['en'])).toBe('de')
    expect(effectiveLang({ ...freshState(), lang: 'pt-BR', langAuto: false }, null, ['en'])).toBe('pt-BR')
  })
})
