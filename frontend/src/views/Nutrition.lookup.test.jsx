// @vitest-environment happy-dom
// The food picker after a database search: a search that found nothing and a search that could not
// ask look different, and a source that failed does not hide the other one's results.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Nutrition from './Nutrition.jsx'

const clone = v => JSON.parse(JSON.stringify(v))
const mounted = []
const btn = (host, label) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label || b.getAttribute('aria-label') === label)
const rowWith = (host, text) => [...host.querySelectorAll('button, .item')].find(b => b.textContent.includes(text))
const render = node => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(node))
  return host
}
const mount = () => render(<MemoryRouter><Nutrition /></MemoryRouter>)
const topSheet = () => {
  const sheet = useUI.getState().sheets.at(-1)
  return render(sheet.render(() => useUI.getState().closeSheet(sheet.id)))
}
const typeInto = (el, value) => {
  const set = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set
  act(() => { set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
}
const answer = body => vi.fn().mockResolvedValue({ ok: true, json: async () => body })
const food = { id: 'off-1', src: 'external', source: 'Open Food Facts', name: 'Cuscuz xyz', brand: 'Marca', base: 'g', kcal: 112, p: 2.3, c: 25, f: 0.2 }
const ok = { state: 'ok' }

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  document.body.innerHTML = ''
  const S = clone(useStore.getState().S)
  for (const k of ['nutritionFoods', 'nutritionMeals', 'nutritionWater', 'nutritionPlans']) S[k] = {}
  S.nutritionProfile = {}
  useStore.setState({ S, user: null })
  vi.useFakeTimers()
})
afterEach(() => {
  act(() => { mounted.splice(0).forEach(r => r.unmount()) })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// Opens the picker from a meal, types a word no local food has and searches.
async function search(word, fetchMock) {
  vi.stubGlobal('fetch', fetchMock)
  const host = mount()
  act(() => { btn(host, 'Add food').click() })
  const sheet = topSheet()
  typeInto(sheet.querySelector('input'), word)
  return { sheet, go: async () => { act(() => { btn(sheet, 'Search').click() }); await act(async () => { await vi.advanceTimersByTimeAsync(400) }) } }
}

describe('food picker, external search', () => {
  it('before searching, a word with no local match invites the search instead of claiming nothing exists', async () => {
    const { sheet } = await search('cuscuz', answer({ foods: [] }))
    expect(sheet.textContent).toContain('Press Search to look in the food databases too.')
    expect(sheet.textContent).not.toContain('No matching foods found.')
  })

  it('every source answered and nothing matched: "No matching foods found", and who was asked', async () => {
    const { sheet, go } = await search('cuscuz', answer({ foods: [], available: { usda: false, openFoodFacts: true }, providers: { openFoodFacts: ok, usda: { state: 'not-configured' } } }))
    await go()
    expect(sheet.textContent).toContain('No matching foods found.')
    expect(sheet.textContent).toContain('Searched: Open Food Facts.')
    expect(sheet.textContent).not.toContain('could not be reached')
  })

  it('a source that failed is not "no results": the failure and its reason are shown', async () => {
    const { sheet, go } = await search('cuscuz', answer({ foods: [], available: { usda: false, openFoodFacts: false }, partial: true, providers: { openFoodFacts: { state: 'error', reason: 'http', status: 503 }, usda: { state: 'not-configured' } } }))
    await go()
    expect(sheet.textContent).toContain('The food databases could not be reached.')
    expect(sheet.textContent).toContain('Details: Open Food Facts: HTTP 503')
    expect(sheet.textContent).not.toContain('No matching foods found.')
  })

  it('a server that does not answer is said to be so (this was shown as "no results")', async () => {
    const { sheet, go } = await search('cuscuz', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await go()
    expect(sheet.textContent).toContain('The server did not answer, so the food databases could not be searched.')
    expect(sheet.textContent).toContain('manual entry still work')
    expect(sheet.textContent).not.toContain('No matching foods found.')
  })

  it('one source failing keeps the other one\'s foods and says some were missed', async () => {
    const { sheet, go } = await search('cuscuz', answer({ foods: [food], available: { usda: true, openFoodFacts: true }, partial: true, providers: { openFoodFacts: ok, usda: { state: 'error', reason: 'http', status: 429 } } }))
    await go()
    expect(rowWith(sheet, 'Cuscuz xyz')).toBeTruthy()
    expect(sheet.textContent).toContain('Some food databases could not be reached.')
    expect(sheet.textContent).toContain('USDA FoodData Central: HTTP 429')
  })

  it('held back by the request limit: told to wait, not told nothing exists', async () => {
    const { sheet, go } = await search('cuscuz', answer({ foods: [], available: { usda: false, openFoodFacts: false }, partial: true, providers: { openFoodFacts: { state: 'throttled' } } }))
    await go()
    expect(sheet.textContent).toContain('allow only a few searches a minute')
  })

  it('the same words in a new food form answer the same way', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const host = mount()
    act(() => { btn(host, 'Foods').click() })
    act(() => { rowWith(host, 'New food').click() })
    const sheet = topSheet()
    typeInto(sheet.querySelector('input[aria-label="Search foods"]'), 'cuscuz')
    act(() => { btn(sheet, 'Search').click() })
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(sheet.textContent).toContain('The server did not answer')
    // manual entry is untouched
    typeInto(sheet.querySelector('input[aria-label="Name"]'), 'Cuscuz')
    typeInto(sheet.querySelector('input[aria-label="kcal"]'), '112')
    typeInto(sheet.querySelector('input[aria-label="Protein (g)"]'), '2')
    typeInto(sheet.querySelector('input[aria-label="Carbs (g)"]'), '25')
    typeInto(sheet.querySelector('input[aria-label="Fat (g)"]'), '0.2')
    act(() => { btn(sheet, 'Save').click() })
    expect(Object.values(useStore.getState().S.nutritionFoods).some(f => f.name === 'Cuscuz')).toBe(true)
  })

  it('the local catalogue keeps answering with the server down', async () => {
    const { sheet, go } = await search('banana', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(rowWith(sheet, 'Banana')).toBeTruthy()   // local, before and without any search
    await go()
    expect(rowWith(sheet, 'Banana')).toBeTruthy()
  })
})
