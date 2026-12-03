import { describe, expect, it } from 'vitest'
import { readingText, currentTargets, targetsText, targetsMoved, validTargets, applyNutritionTargets, recordNutrition } from './nutrition-check.js'
import { emptyCoach } from './coach.js'

const base = () => ({
  unit: 'kg',
  nutritionProfile: { goal: 'lose', kcal: 2200, p: 150, c: 240, f: 70, water: 2500, diet: ['vegetarian'], avoid: ['peanut'] },
  nutritionPlans: { p1: { name: 'Plan', meals: [{ slot: 'lunch', items: [{ foodId: 'ref-rice-white', amt: 100 }] }], _ts: 1 } },
  nutritionMeals: { m1: { d: '2026-11-30', slot: 'lunch', items: [{ name: 'x', base: 'g', amt: 100, per: { kcal: 100, p: 1, c: 20, f: 1 } }], _ts: 1 } },
  coach: emptyCoach()
})
const adjust = { from: { kcal: 2200, p: 150, c: 240, f: 70 }, to: { kcal: 2000, p: 150, c: 205, f: 67 } }

describe('the words for a check that ended without a proposal', () => {
  it('names what is missing, and assumes nothing about days that were not logged', () => {
    const r = readingText('insufficient:weight,intake')
    expect(r).toContain('four weigh-ins')
    expect(r).toContain('seven days')
    expect(r).toContain('assume nothing')
  })
  it('explains how to turn the sharing on', () => {
    expect(readingText('not-shared')).toContain('What the Coach sees')
  })
  it('shows a model sentence as it was written', () => {
    expect(readingText('Your weight is steady, keep going.')).toBe('Your weight is steady, keep going.')
  })
})

describe('the targets as they stand', () => {
  it('reads the four numbers and writes them as one line', () => {
    expect(currentTargets(base())).toEqual({ kcal: 2200, p: 150, c: 240, f: 70 })
    expect(targetsText({ kcal: 2000, p: 150, c: 205, f: 67 })).toBe('2000 kcal · P 150 g · C 205 g · F 67 g')
    expect(targetsText({ kcal: null, p: null, c: null, f: null })).toBe('not set')
  })
  it('knows when the person changed their targets after the check was made', () => {
    const S = base()
    expect(targetsMoved(S, { adjust })).toBe(false)
    S.nutritionProfile.kcal = 2100
    expect(targetsMoved(S, { adjust })).toBe(true)
    expect(targetsMoved(S, {})).toBe(false)
  })
})

describe('what is allowed into the profile', () => {
  it('refuses numbers that are not whole, are under the floor or do not add up', () => {
    expect(validTargets(adjust.to)).toBe(true)
    expect(validTargets({ ...adjust.to, kcal: 1100, p: 100, c: 150, f: 40 })).toBe(false)   // under 1200
    expect(validTargets({ ...adjust.to, c: 20.5 })).toBe(false)
    expect(validTargets({ ...adjust.to, c: 400 })).toBe(false)                              // does not add up
    expect(validTargets({ kcal: 2000 })).toBe(false)
    expect(validTargets(null)).toBe(false)
  })
  it('changes the four targets and nothing else: goal, water, diet, avoided foods, plans and meals stay', () => {
    const S = base()
    const plans = JSON.stringify(S.nutritionPlans), meals = JSON.stringify(S.nutritionMeals)
    const res = applyNutritionTargets(S, { to: adjust.to })
    expect(res).toEqual({ from: { kcal: 2200, p: 150, c: 240, f: 70 }, to: adjust.to })
    expect(S.nutritionProfile).toMatchObject({ kcal: 2000, p: 150, c: 205, f: 67, goal: 'lose', water: 2500, diet: ['vegetarian'], avoid: ['peanut'] })
    expect(JSON.stringify(S.nutritionPlans)).toBe(plans)
    expect(JSON.stringify(S.nutritionMeals)).toBe(meals)
  })
  it('writes nothing when the proposal is not acceptable', () => {
    const S = base(), before = JSON.stringify(S.nutritionProfile)
    expect(applyNutritionTargets(S, { to: { ...adjust.to, kcal: 900 } })).toBeNull()
    expect(applyNutritionTargets(S, null)).toBeNull()
    expect(JSON.stringify(S.nutritionProfile)).toBe(before)
  })
  it('sets targets for someone who had none', () => {
    const S = { nutritionProfile: {} }
    expect(applyNutritionTargets(S, { to: adjust.to }).from).toEqual({ kcal: null, p: null, c: null, f: null })
    expect(S.nutritionProfile.kcal).toBe(2000)
  })
})

describe('the log keeps the check', () => {
  it('records the reading, its data, the period and what was decided', () => {
    const S = base()
    const id = recordNutrition(S, { id: 'j1', summary: 's', situation: 'sit', evidence: ['e1'], why: 'w', impact: 'i', confidence: 'medium', period: { from: '2026-11-04', to: '2026-12-01' }, goal: 'lose', adjust, professional: null }, 'applied', { from: adjust.from, to: adjust.to })
    const e = S.coach.log.find(x => x.id === id)
    expect(e).toMatchObject({ kind: 'nutrition', status: 'applied', proposalId: 'j1', evidence: ['e1'], period: { from: '2026-11-04', to: '2026-12-01' }, adjust, applied: { to: adjust.to } })
  })
})
