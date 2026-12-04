// Karma has no release repository of its own yet (lib/distribution.js UPDATE_REPO is null), so the
// updater must not ask the project it was forked from: no request, no update, no offer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkForUpdate, resetUpdateCheck, RELEASES_PAGE, UPDATES_AVAILABLE } from './update.js'
import { UPDATE_REPO } from './distribution.js'

describe('the updater without a release repository', () => {
  beforeEach(() => { resetUpdateCheck(); globalThis.fetch = vi.fn() })
  afterEach(() => { delete globalThis.fetch })

  it('is off by default', () => {
    expect(UPDATE_REPO).toBeNull()
    expect(UPDATES_AVAILABLE).toBe(false)
    expect(RELEASES_PAGE).toBeNull()
  })

  it('answers "nothing newer" without making a request', async () => {
    const r = await checkForUpdate()
    expect(r).toMatchObject({ hasUpdate: false, apkUrl: null, hashUrl: null, latestVersion: __APP_VERSION__ })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })
})
