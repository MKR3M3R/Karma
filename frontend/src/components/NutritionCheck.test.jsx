// @vitest-environment happy-dom
// The diet check card: what it shows, and that the person's targets change only after a second,
// explicit confirmation, while plans and logged meals never change at all.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), resolve: vi.fn(() => Promise.resolve({})) }))
vi.mock('../sheets.jsx', () => ({ confirmSheet: mocks.confirm }))
vi.mock('../lib/coach-api.js', () => ({ resolvePending: mocks.resolve }))
vi.mock('../coach.css', () => ({}))

import { NutritionCard, NutritionBody } from './NutritionCheck.jsx'
import { emptyCoach } from '../lib/coach.js'

const proposal = (over = {}) => ({
  id: 'job1', kind: 'nutrition', summary: 'Lower calories by 200 kcal', situation: 'Weight has not moved in four weeks while intake sits near the target.',
  evidence: ['Weight trend 0.0 kg/week over 28 days (9 weigh-ins)', 'Logged intake 2150 kcal/day over 20 days'],
  adjust: { from: { kcal: 2200, p: 150, c: 240, f: 70 }, to: { kcal: 2000, p: 150, c: 205, f: 67 } },
  timing: ['Spread protein across three meals'], why: 'Intake matches the target but the scale is flat.', impact: 'Expect about 0.3 kg a week; look again in three weeks.',
  confidence: 'medium', period: { from: '2026-11-04', to: '2026-12-01' }, goal: 'lose', professional: null, ...over
})
const state = () => ({
  unit: 'kg', coach: emptyCoach(),
  nutritionProfile: { goal: 'lose', kcal: 2200, p: 150, c: 240, f: 70, water: 2500 },
  nutritionPlans: { p1: { name: 'Plan', meals: [{ slot: 'lunch', items: [{ foodId: 'ref-rice-white', amt: 100 }] }], _ts: 1 } },
  nutritionMeals: { m1: { d: '2026-11-30', slot: 'lunch', items: [{ name: 'x', base: 'g', amt: 100, per: { kcal: 100, p: 1, c: 20, f: 1 } }], _ts: 1 } }
})

let host, root, S, toast, refresh, again
const btn = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const mount = (p, mutate) => {
  S = state(); if (mutate) mutate(S)
  toast = vi.fn(); refresh = vi.fn(); again = vi.fn()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<NutritionCard p={p} S={S} update={fn => fn(S)} toast={toast} refresh={refresh} onAgain={again} />))
}
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; mocks.confirm.mockClear(); mocks.resolve.mockClear(); document.body.innerHTML = '' })
afterEach(() => { act(() => root && root.unmount()) })

describe('what the card shows', () => {
  it('has the situation, the data and its period, the adjustment, the reason and the impact', () => {
    mount(proposal())
    const t = host.textContent
    expect(t).toContain('Situation')
    expect(t).toContain('Weight has not moved in four weeks')
    expect(t).toContain('Data used')
    expect(t).toContain('9 weigh-ins')
    expect(t).toContain('28 days')            // the period
    expect(t).toContain('Recommended adjustment')
    expect(t).toContain('2200')               // before
    expect(t).toContain('2000')               // after
    expect(t).toContain('Why')
    expect(t).toContain('What to expect')
    expect(t).toContain('Spread protein across three meals')
    expect(t).toContain('not medical advice')
  })
  it('says a dietitian or doctor should look, when the app flagged it', () => {
    mount(proposal({ professional: { reasons: ['fast-loss'], note: 'Weight is falling quickly; a dietitian should look.' } }))
    expect(host.querySelector('[role=note]').textContent).toContain('a dietitian should look')
  })
  it('offers nothing to accept when no change is suggested', () => {
    mount(proposal({ adjust: undefined }))
    expect(btn('Update my targets')).toBeUndefined()
    expect(host.textContent).toContain('No change to your targets is suggested')
    expect(btn('Got it')).toBeTruthy()
  })
})

describe('accepting', () => {
  it('asks first and changes nothing until the confirmation is given', () => {
    mount(proposal())
    act(() => btn('Update my targets').click())
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(mocks.confirm.mock.calls[0][0].message).toContain('2200 kcal')
    expect(mocks.confirm.mock.calls[0][0].message).toContain('2000 kcal')
    expect(S.nutritionProfile.kcal).toBe(2200)
    expect(mocks.resolve).not.toHaveBeenCalled()
    expect(S.coach.log || []).toHaveLength(0)
  })
  it('on confirmation updates the four targets only, keeps the plan and the meals as they were, and logs it', () => {
    mount(proposal())
    const plans = JSON.stringify(S.nutritionPlans), meals = JSON.stringify(S.nutritionMeals)
    act(() => btn('Update my targets').click())
    act(() => mocks.confirm.mock.calls[0][0].onConfirm())
    expect(S.nutritionProfile).toMatchObject({ kcal: 2000, p: 150, c: 205, f: 67, goal: 'lose', water: 2500 })
    expect(JSON.stringify(S.nutritionPlans)).toBe(plans)
    expect(JSON.stringify(S.nutritionMeals)).toBe(meals)
    expect(mocks.resolve).toHaveBeenCalledWith({ accepted: ['nutrition'] })
    expect(S.coach.log.at(-1)).toMatchObject({ kind: 'nutrition', status: 'applied', applied: { from: { kcal: 2200 }, to: { kcal: 2000 } } })
    expect(S.coach.chat.at(-1)).toMatchObject({ kind: 'applied' })
    expect(toast).toHaveBeenCalledWith('Targets updated')
  })
  it('refuses a proposal whose numbers are not acceptable, even when confirmed', () => {
    mount(proposal({ adjust: { from: { kcal: 2200, p: 150, c: 240, f: 70 }, to: { kcal: 900, p: 100, c: 100, f: 20 } } }))
    act(() => btn('Update my targets').click())
    act(() => mocks.confirm.mock.calls[0][0].onConfirm())
    expect(S.nutritionProfile.kcal).toBe(2200)
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
  it('cannot be applied once the person changed their targets after the check', () => {
    mount(proposal(), s => { s.nutritionProfile.kcal = 2100 })
    expect(host.textContent).toContain('Your targets changed since this check')
    expect(btn('Update my targets').disabled).toBe(true)
    act(() => btn('Update my targets').click())
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(S.nutritionProfile.kcal).toBe(2100)
  })
})

describe('rejecting and asking again', () => {
  it('"Not now" changes nothing and is kept in the log as declined', () => {
    mount(proposal())
    act(() => btn('Not now').click())
    expect(S.nutritionProfile).toMatchObject({ kcal: 2200, p: 150, c: 240, f: 70 })
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(mocks.resolve).toHaveBeenCalledWith({ dismissed: true })
    expect(S.coach.log.at(-1)).toMatchObject({ kind: 'nutrition', status: 'declined' })
  })
  it('"Check again" closes this one without touching the targets and starts a new check', async () => {
    mount(proposal())
    await act(async () => { btn('Check again').click() })
    expect(S.nutritionProfile.kcal).toBe(2200)
    expect(S.coach.log.at(-1)).toMatchObject({ status: 'again' })
    expect(again).toHaveBeenCalledTimes(1)
  })
})

describe('the read-only view from the log', () => {
  it('shows the same facts without any buttons', () => {
    const h = document.createElement('div'); document.body.appendChild(h)
    const r = createRoot(h)
    act(() => r.render(<NutritionBody p={proposal()} />))
    expect(h.textContent).toContain('Logged intake 2150 kcal/day')
    expect(h.querySelectorAll('button')).toHaveLength(0)
    act(() => r.unmount())
  })
})
