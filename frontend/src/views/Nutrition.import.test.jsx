// @vitest-environment happy-dom
// Importing a meal plan and a shopping list, and making a list from a plan, through the real
// Nutrition screen: pick or paste, review and edit, save, and the same thing twice does not double.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Nutrition from './Nutrition.jsx'
import { bindUI } from '../components/ui.jsx'
import { plansOf, withPlan, itemFromFood, foodById } from '../lib/nutrition.js'
import { listsOf, itemsOf } from '../lib/shopping.js'

bindUI(useUI)
const clone = v => JSON.parse(JSON.stringify(v))
const mounted = []
const btn = (host, label) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label || b.getAttribute('aria-label') === label)
const rowWith = (host, text) => [...host.querySelectorAll('button, .item, [role=button]')].find(b => b.textContent.includes(text))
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
const press = (host, label) => act(() => { btn(host, label).click() })
const tap = (host, text) => act(() => { rowWith(host, text).click() })
const S = () => useStore.getState().S
const PLAN = 'Plano da Ana\nCafé da manhã 07:00\nBanana 100 g\n2 fatias de pão integral\nObs: sem açúcar\nAlmoço 12:30\nArroz branco cozido 100 g\nFeijão preto cozido 4 colheres de sopa'

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  document.body.innerHTML = ''
  const s = clone(useStore.getState().S)
  for (const k of ['nutritionFoods', 'nutritionMeals', 'nutritionWater', 'nutritionPlans', 'shoppingLists', 'shoppingItems']) s[k] = {}
  s.nutritionProfile = {}
  useStore.setState({ S: s, user: null })
})
afterEach(() => { act(() => { mounted.splice(0).forEach(r => r.unmount()) }); vi.useRealTimers() })

const toPlans = host => press(host, 'Plans')
const readPasted = (host, text) => {
  toPlans(host)
  tap(host, 'Import a plan')
  const start = topSheet()
  typeInto(start.querySelector('textarea'), text)
  press(start, 'Read text')
  return topSheet()
}

describe('importing a meal plan', () => {
  it('pastes text, reviews what was read, and saves it as a plan with hours, notes and uncounted foods', () => {
    const host = mount()
    const review = readPasted(host, PLAN)
    expect(review.textContent).toContain('Review the plan')
    expect(review.textContent).toContain('2 meals · 4 foods · 2 counted · 2 kept as written')
    expect(plansOf(S())).toHaveLength(0)   // nothing is saved before the review is confirmed
    press(review, 'Save (1)')
    const [plan] = plansOf(S())
    expect(plan.name).toBe('Plano da Ana')
    expect(plan.meals.map(m => [m.slot, m.time])).toEqual([['breakfast', '07:00'], ['lunch', '12:30']])
    expect(plan.meals[0].note).toBe('sem açúcar')
    expect(plan.meals[0].items[0]).toMatchObject({ foodId: 'ref-banana', amt: 100 })
    expect(plan.meals[0].loose[0]).toMatchObject({ name: 'pão integral', n: 2, unit: 'fatia', raw: '2 fatias de pão integral' })
    expect(plan.meals[1].loose[0]).toMatchObject({ n: 4, unit: 'colher de sopa' })
    expect(plan.imported.sig).toBeTruthy()
  })

  it('lets the person edit a line before saving: a food and grams make a kept line counted', () => {
    const host = mount()
    const review = readPasted(host, 'Almoço\n2 ovos')
    expect(review.textContent).toContain('kept as written')
    tap(review, 'ovos')
    const line = topSheet()
    typeInto(line.querySelector('input[aria-label="Amount"]'), '100')
    press(line, 'g')
    const eggBtn = [...line.querySelectorAll('button')].find(b => /Ovo cozido|Egg, boiled/.test(b.textContent))
    expect(eggBtn).toBeTruthy()
    act(() => { eggBtn.click() })
    press(line, 'Save')
    press(review, 'Save (1)')
    expect(plansOf(S())[0].meals[0].items[0]).toMatchObject({ foodId: 'ref-egg', amt: 100 })
  })

  it('leaves a line out when asked, and drops the meal left empty', () => {
    const host = mount()
    const review = readPasted(host, 'Café da manhã\nBanana 100 g\nJantar\nSopa')
    tap(review, 'Sopa')
    press(topSheet(), 'Leave out')
    press(review, 'Save (1)')
    expect(plansOf(S())[0].meals.map(m => m.slot)).toEqual(['breakfast'])
  })

  it('does not add the same plan twice, and does not overwrite one that has the same name', () => {
    const host = mount()
    press(readPasted(host, PLAN), 'Save (1)')
    const again = readPasted(host, PLAN)
    expect(again.textContent).toContain('Already saved: skipped')
    expect(btn(again, 'Save').disabled).toBe(true)
    press(again, 'Save it again anyway')
    press(again, 'Save (1)')
    expect(plansOf(S()).map(p => p.name).sort()).toEqual(['Plano da Ana', 'Plano da Ana (2)'])
    // a same-named plan with other content gets a new name and leaves the first alone
    const other = readPasted(host, PLAN.replace('Banana 100 g', 'Banana 120 g'))
    expect(other.textContent).toContain('saved as “Plano da Ana (3)”')
    press(other, 'Save (1)')
    expect(plansOf(S())).toHaveLength(3)
    expect(plansOf(S()).find(p => p.name === 'Plano da Ana').meals[0].items[0].amt).toBe(100)
  })

  it('reads a picked text file, and explains a photo instead of guessing', async () => {
    const host = mount()
    toPlans(host)
    tap(host, 'Import a plan')
    const start = topSheet()
    const input = start.querySelector('[data-testid="plan-file"]')
    const pick = file => act(async () => { Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true })) })
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'cardapio.jpg', { type: 'image/jpeg' })
    await pick(photo)
    expect(start.querySelector('[role=alert]').textContent).toContain('That is a photo')
    expect(start.textContent).toContain('Live Text')
    const txt = new File([PLAN], 'plano.txt', { type: 'text/plain' })
    await pick(txt)
    await act(async () => { await Promise.resolve() })
    expect(topSheet().textContent).toContain('Review the plan')
    expect(topSheet().textContent).toContain('Imported from plano.txt')
  })

  it('shows an imported plan with its hours and its uncounted foods, and keeps them when edited', () => {
    const host = mount()
    press(readPasted(host, PLAN), 'Save (1)')
    toPlans(host)
    expect(host.textContent).toContain('2 foods kept as written, not in the totals')
    tap(host, 'Plano da Ana')
    const sheet = topSheet()
    expect(sheet.textContent).toContain('Breakfast · 07:00')
    expect(sheet.textContent).toContain('pão integral · 2 fatia')
    expect(sheet.textContent).toContain('not counted')
    press(sheet, 'Save')
    expect(plansOf(S())[0].meals[0].loose).toHaveLength(1)
    expect(plansOf(S())[0].imported.sig).toBeTruthy()
  })
})

describe('shopping lists', () => {
  const withPlans = () => {
    const rice = itemFromFood(foodById({}, 'ref-rice-white'), 100, 'en')
    useStore.setState({ S: { ...S(), nutritionPlans: withPlan({}, 'p1', { name: 'Dia', meals: [{ slot: 'lunch', items: [rice], loose: [{ name: 'Feijão', n: 4, unit: 'colher de sopa' }] }] }, 1) } })
  }
  const openList = (host, name) => { toPlans(host); tap(host, name); return topSheet() }

  it('makes a list from a plan for some days and people, then it is independent of the plan', () => {
    withPlans()
    const host = mount()
    toPlans(host)
    tap(host, 'List from plans')
    const sheet = topSheet()
    expect(sheet.textContent).toContain('Grams and millilitres are never converted')
    press(sheet, 'Create list')
    const [list] = listsOf(S())
    expect(list).toMatchObject({ name: 'Dia', days: 7, from: ['Dia'] })
    expect(itemsOf(S(), list.id).map(i => [i.name, i.n, i.unit])).toEqual([['Feijão', 28, 'colher de sopa'], ['White rice, cooked', 700, 'g']])
    // the plan is deleted: the list stays as it was
    act(() => { Object.assign(S(), { nutritionPlans: {} }) })
    useStore.setState({ S: { ...S(), nutritionPlans: withPlan(S().nutritionPlans, 'p1', null, 9) } })
    expect(itemsOf(S(), list.id)).toHaveLength(2)
  })

  it('ticks items as bought, tracks what is left, adds, edits, removes and adds up repeated items', () => {
    withPlans()
    const host = mount()
    toPlans(host)
    tap(host, 'List from plans')
    press(topSheet(), 'Create list')
    const list = topSheet()
    expect(list.textContent).toContain('0 of 2 bought')
    act(() => { list.querySelector('[role=checkbox][aria-label="White rice, cooked"]').click() })
    expect(list.textContent).toContain('1 of 2 bought')
    expect(itemsOf(S(), listsOf(S())[0].id).find(i => i.bought).name).toBe('White rice, cooked')
    expect(host.textContent).toContain('1 of 2 bought')   // the Plans tab follows
    typeInto(list.querySelector('input[aria-label="Add"]'), '2 kg café')
    press(list, 'Add')
    typeInto(list.querySelector('input[aria-label="Add"]'), 'café 500 g')
    press(list, 'Add')
    expect(itemsOf(S(), listsOf(S())[0].id).filter(i => i.name === 'café')).toHaveLength(2)
    press(list, 'Add up repeated items')
    const coffee = itemsOf(S(), listsOf(S())[0].id).filter(i => i.name === 'café')
    expect(coffee).toHaveLength(1)
    expect(coffee[0]).toMatchObject({ n: 2500, unit: 'g' })
    // edit: the item sheet changes the amount
    act(() => { [...list.querySelectorAll('[role=button]')].find(b => b.textContent.includes('café')).click() })
    const edit = topSheet()
    typeInto(edit.querySelector('input[aria-label="Amount"]'), '3')
    typeInto(edit.querySelector('input[aria-label="Unit (g, ml, un, pack...)"]'), 'pacote')
    press(edit, 'Save')
    expect(itemsOf(S(), listsOf(S())[0].id).find(i => i.name === 'café')).toMatchObject({ n: 3, unit: 'pacote' })
    // remove the bought ones
    press(list, 'Remove bought items')
    expect(itemsOf(S(), listsOf(S())[0].id).some(i => i.bought)).toBe(false)
  })

  it('imports a list from pasted text into a new list, ticked items arrive ticked, and the same import is refused twice', () => {
    const host = mount()
    toPlans(host)
    tap(host, 'Import a list')
    const start = topSheet()
    typeInto(start.querySelector('textarea'), '[x] leite 1 l\n[ ] arroz 2 kg\n[ ] arroz 1 kg\nSabão 1 pacote')
    press(start, 'Read text')
    const review = topSheet()
    expect(review.textContent).toContain('3 items')
    press(review, 'Save')
    const [list] = listsOf(S())
    expect(itemsOf(S(), list.id).map(i => [i.name, i.n, i.unit, i.bought])).toEqual([['arroz', 3000, 'g', false], ['Sabão', 1, 'pacote', false], ['leite', 1000, 'ml', true]])
    // the same text into the same list again: refused, nothing added
    toPlans(host)
    tap(host, 'Import a list')
    const start2 = topSheet()
    typeInto(start2.querySelector('textarea'), '[x] leite 1 l\n[ ] arroz 2 kg\n[ ] arroz 1 kg\nSabão 1 pacote')
    press(start2, 'Read text')
    const review2 = topSheet()
    tap(review2, 'A new list')
    tap(topSheet(), list.name)
    press(review2, 'Save')
    expect(useUI.getState().toastMsg).toContain('already in that list')
    expect(itemsOf(S(), list.id)).toHaveLength(3)
  })

  it('names why it cannot read a photo for a list too', async () => {
    const host = mount()
    toPlans(host)
    tap(host, 'Import a list')
    const start = topSheet()
    const input = start.querySelector('[data-testid="list-file"]')
    await act(async () => { Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'lista.png')], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(start.querySelector('[role=alert]').textContent).toContain('That is a photo')
  })

  it('deletes a list with its items and nothing else', () => {
    withPlans()
    const host = mount()
    toPlans(host)
    tap(host, 'List from plans')
    press(topSheet(), 'Create list')
    const list = topSheet()
    press(list, 'Delete')
    press(topSheet(), 'Delete')
    expect(listsOf(S())).toEqual([])
    expect(plansOf(S())).toHaveLength(1)
  })
})
