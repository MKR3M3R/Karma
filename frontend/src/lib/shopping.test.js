import { describe, it, expect } from 'vitest'
import {
  familyOf, canonicalQty, formatQty, readShopItem, readList, listsOf, itemsOf, withList, withShopItem, withoutList, nextOrd, nameKey, keyOf, groupItems,
  itemsFromPlans, listFromPlans, listText, exportShopping,
} from './shopping.js'
import { withPlan, plansOf, itemFromFood, foodById, clearedNutrition } from './nutrition.js'

const rice = n => itemFromFood(foodById({}, 'ref-rice-white'), n, 'pt')
const milk = n => itemFromFood(foodById({}, 'ref-milk-whole'), n, 'pt')

describe('units', () => {
  it('has three kinds of family: mass, volume, and each other unit on its own', () => {
    expect(familyOf('g')).toBe('mass'); expect(familyOf('kg')).toBe('mass')
    expect(familyOf('ml')).toBe('volume'); expect(familyOf('litros')).toBe('volume')
    expect(familyOf('colher de sopa')).toBe('u:colher de sopa')
    expect(familyOf('unidades')).toBe('u:un')
    expect(familyOf('')).toBe('none')
    expect(familyOf('g')).not.toBe(familyOf('ml'))
  })
  it('brings kg and l to g and ml and leaves other units alone', () => {
    expect(canonicalQty(1.5, 'kg')).toEqual({ n: 1500, unit: 'g' })
    expect(canonicalQty(2, 'l')).toEqual({ n: 2000, unit: 'ml' })
    expect(canonicalQty(3, 'pacotes')).toEqual({ n: 3, unit: 'pacote' })
    expect(canonicalQty(4, 'colheres de sopa')).toEqual({ n: 4, unit: 'colher de sopa' })
    expect(canonicalQty(0, 'g').n).toBeNull()
  })
  it('shows the bigger unit from 1000', () => {
    expect(formatQty({ n: 1500, unit: 'g' })).toBe('1.5 kg')
    expect(formatQty({ n: 500, unit: 'g' })).toBe('500 g')
    expect(formatQty({ n: 2000, unit: 'ml' })).toBe('2 l')
    expect(formatQty({ n: 3, unit: 'un' })).toBe('3 un')
    expect(formatQty({ unit: 'a gosto' })).toBe('a gosto')
    expect(formatQty({ name: 'sal' })).toBe('')
  })
})

describe('records', () => {
  it('reads an item back and refuses one with no list or no name', () => {
    expect(readShopItem({ list: 'l', name: 'Arroz', n: 2, unit: 'kg', bought: true, note: ' x ' })).toEqual({ list: 'l', name: 'Arroz', bought: true, n: 2000, unit: 'g', note: 'x', ord: 0 })
    expect(readShopItem({ name: 'Arroz' })).toBeNull()
    expect(readShopItem({ list: 'l', name: ' ' })).toBeNull()
    expect(readShopItem({ list: 'l', name: 'a', bought: 'yes' }).bought).toBe(false)
  })
  it('reads a list with its limits', () => {
    expect(readList({ name: 'Semana', people: 2, days: 7, from: ['A'], sigs: ['s'] })).toEqual({ name: 'Semana', people: 2, days: 7, from: ['A'], sigs: ['s'] })
    expect(readList({ name: 'x', people: 99, days: 99 })).toEqual({ name: 'x' })
    expect(readList({})).toBeNull()
  })
  it('stores lists and items stamped, counts them, and removal is a stamped empty entry', () => {
    let S = { shoppingLists: withList({}, 'L', { name: 'Casa' }, 1), shoppingItems: {} }
    S.shoppingItems = withShopItem(S.shoppingItems, 'a', { list: 'L', name: 'Arroz', ord: 1 }, 2)
    S.shoppingItems = withShopItem(S.shoppingItems, 'b', { list: 'L', name: 'Leite', ord: 2, bought: true }, 3)
    S.shoppingItems = withShopItem(S.shoppingItems, 'c', { list: 'OTHER', name: 'X' }, 4)
    expect(listsOf(S)).toMatchObject([{ id: 'L', name: 'Casa', total: 2, bought: 1, pending: 1 }])
    expect(itemsOf(S, 'L').map(i => i.name)).toEqual(['Arroz', 'Leite'])   // pending first
    expect(nextOrd(S, 'L')).toBe(3)
    const gone = withoutList(S, 'L', 9)
    expect(gone.shoppingLists.L).toEqual({ _ts: 9 })
    expect(gone.shoppingItems.a).toEqual({ _ts: 9 })
    expect(gone.shoppingItems.c.name).toBe('X')
    expect(listsOf({ ...S, ...gone })).toEqual([])
  })
})

describe('grouping repeated items', () => {
  const row = (name, n, unit, extra = {}) => ({ id: name + n + unit, name, n, unit, bought: false, ...extra })
  it('adds the same food in the same family, accents, case and plurals ignored', () => {
    const r = groupItems([row('Arroz', 500, 'g'), row('arroz', 1, 'kg'), row('Ovos', 6, 'un'), row('Ovo', 6, 'unidades')])
    expect(r.items.map(x => [x.name, x.n, x.unit])).toEqual([['Arroz', 1500, 'g'], ['Ovos', 12, 'un']])
    expect(r.merged).toHaveLength(2)
  })
  it('never adds across mass, volume or household measures', () => {
    const r = groupItems([row('Leite', 200, 'g'), row('Leite', 200, 'ml'), row('Arroz', 100, 'g'), row('Arroz', 4, 'colheres de sopa'), row('Arroz', 1, 'pacote')])
    expect(r.items).toHaveLength(5)
    expect(r.merged).toEqual([])
  })
  it('keeps ticked and unticked apart, and items with no amount apart from items with one', () => {
    const r = groupItems([row('Arroz', 1, 'kg', { bought: true }), row('Arroz', 1, 'kg'), { id: 'x', name: 'Sal', bought: false }, { id: 'y', name: 'Sal', bought: false }, row('Sal', 1, 'kg')])
    expect(r.items.map(x => x.name)).toEqual(['Arroz', 'Arroz', 'Sal', 'Sal'])
    expect(r.merged).toEqual(['y'])
  })
  it('groups by the food when it has one, whatever the written name', () => {
    const r = groupItems([row('Arroz branco', 100, 'g', { foodId: 'ref-rice-white' }), row('Arroz cozido', 100, 'g', { foodId: 'ref-rice-white' })])
    expect(r.items).toHaveLength(1)
    expect(keyOf(row('a', 1, 'g'))).toBe(keyOf(row('A', 2, 'kg')))
    expect(nameKey('Pão de queijo')).toBe('pao queijo')
  })
})

describe('a list from plans', () => {
  const plan = { name: 'Dia', meals: [
    { slot: 'lunch', items: [rice(100), milk(200)], loose: [{ name: 'Feijão', n: 4, unit: 'colher de sopa' }, { name: 'Sal' }] },
    { slot: 'dinner', items: [rice(150)], loose: [{ name: 'Ovos', n: 2, unit: 'un' }, { name: 'feijão', n: 2, unit: 'colher de sopa' }] },
  ] }
  it('multiplies by days and people and adds the same food in the same unit', () => {
    const r = Object.fromEntries(itemsFromPlans([plan], { days: 7, people: 2 }).map(i => [i.name, i]))
    expect(r['Arroz branco cozido']).toMatchObject({ n: 3500, unit: 'g' })   // (100 + 150) x 14
    expect(r['Leite integral']).toMatchObject({ n: 2800, unit: 'ml' })
    expect(r['Feijão']).toMatchObject({ n: 84, unit: 'colher de sopa' })    // (4 + 2) x 14, written units only
    expect(r['Ovos']).toMatchObject({ n: 28, unit: 'un' })
    expect(r['Sal']).toEqual({ name: 'Sal' })
  })
  it('never turns a spoon or a piece into grams, nor grams into millilitres', () => {
    const p = { name: 'P', meals: [{ slot: 'lunch', items: [rice(100)], loose: [{ name: 'Arroz branco cozido', n: 2, unit: 'colher de sopa' }, { name: 'Arroz branco cozido', n: 100, unit: 'ml' }] }] }
    expect(itemsFromPlans([p]).filter(i => i.name === 'Arroz branco cozido')).toHaveLength(3)
  })
  it('keeps days and people within their limits', () => {
    expect(itemsFromPlans([plan], { days: 999, people: 999 }).find(i => i.name === 'Ovos').n).toBe(2 * 31 * 20)
    expect(itemsFromPlans([plan], { days: 0, people: 0 }).find(i => i.name === 'Ovos').n).toBe(2)
  })
  it('makes a list of its own: changing or deleting the plan afterwards changes nothing in it', () => {
    let S = { nutritionPlans: withPlan({}, 'p', plan, 1), shoppingLists: {}, shoppingItems: {} }
    let n = 0
    const made = listFromPlans(S, plansOf(S), { name: 'Semana', days: 3, people: 2, makeId: () => 'id' + (++n) })
    S.shoppingLists = withList(S.shoppingLists, made.id, made.list)
    for (const { id, ...rest } of made.items) S.shoppingItems = withShopItem(S.shoppingItems, id, rest)
    const before = JSON.stringify(itemsOf(S, made.id))
    S.nutritionPlans = withPlan(S.nutritionPlans, 'p', null, 2)
    expect(JSON.stringify(itemsOf(S, made.id))).toBe(before)
    expect(listsOf(S)[0]).toMatchObject({ name: 'Semana', days: 3, people: 2, from: ['Dia'] })
    // and the list can be edited without touching anything else
    S.shoppingItems = withShopItem(S.shoppingItems, made.items[0].id, { ...made.items[0], bought: true }, 5)
    expect(itemsOf(S, made.id).filter(i => i.bought)).toHaveLength(1)
  })
})

describe('text and export', () => {
  it('writes a list as text with boxes, and the importer reads that back', async () => {
    const t = listText([{ name: 'Arroz', n: 1500, unit: 'g', bought: false }, { name: 'Leite', n: 2000, unit: 'ml', bought: true, note: 'integral' }, { name: 'Sal', bought: false }])
    expect(t).toBe('- [ ] Arroz: 1.5 kg\n- [x] Leite: 2 l (integral)\n- [ ] Sal')
    const { shoppingDraftFromText, draftToItems } = await import('./shopping-import.js')
    const items = draftToItems(shoppingDraftFromText(t))
    expect(items.map(i => [i.name, i.n, i.unit, i.bought])).toEqual([['Arroz', 1500, 'g', false], ['Leite', 2000, 'ml', true], ['Sal', undefined, undefined, false]])
  })
  it('exports lists with their items and no stamps, and "delete all nutrition data" clears them too', () => {
    const S = { shoppingLists: withList({}, 'L', { name: 'Casa' }, 1), shoppingItems: withShopItem({}, 'a', { list: 'L', name: 'Arroz', n: 1, unit: 'kg', ord: 1 }, 2) }
    const x = exportShopping(S)
    expect(x.lists[0]).toMatchObject({ id: 'L', name: 'Casa', items: [{ name: 'Arroz', n: 1000, unit: 'g' }] })
    expect(JSON.stringify(x)).not.toContain('_ts')
    const cleared = clearedNutrition(S, 9)
    expect(cleared.shoppingLists.L).toEqual({ _ts: 9 })
    expect(cleared.shoppingItems.a).toEqual({ _ts: 9 })
  })
})
