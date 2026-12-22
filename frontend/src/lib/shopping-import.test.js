// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { readShoppingBytes, shoppingDraftFromText, matchShoppingDraft, draftToItems, draftSig, mergeIntoList, ImportError } from './shopping-import.js'
import { withList, withShopItem, itemsOf } from './shopping.js'

const fx = name => new Uint8Array(readFileSync(new URL('./fixtures/nutrition-import/' + name, import.meta.url)))
const enc = s => new TextEncoder().encode(s)
const items = d => draftToItems(matchShoppingDraft({}, d))

describe('a shopping list from text', () => {
  it('reads sections, ticks and quantities, relates foods, and adds repeated ones up', () => {
    const r = items(shoppingDraftFromText('Hortifruti:\n[x] 2 kg banana\n[ ] tomate 500 g\n[ ] tomate 1 kg\nLeite 2 l\nLeite 500 ml\nArroz 500 g\nArroz 4 colheres de sopa'))
    expect(r.find(i => i.name === 'banana')).toMatchObject({ n: 2000, unit: 'g', foodId: 'ref-banana', bought: true, note: 'Hortifruti' })
    expect(r.find(i => i.name === 'tomate')).toMatchObject({ n: 1500, unit: 'g', foodId: 'ref-tomato', bought: false })
    expect(r.find(i => i.name === 'Leite')).toMatchObject({ n: 2500, unit: 'ml' })
    // grams and spoons of the same food stay two lines
    expect(r.filter(i => i.name === 'Arroz').map(i => [i.n, i.unit])).toEqual([[500, 'g'], [4, 'colher de sopa']])
  })
  it('leaves a ticked item apart from an unticked one of the same food', () => {
    expect(items(shoppingDraftFromText('[x] arroz 1 kg\n[ ] arroz 1 kg'))).toHaveLength(2)
  })
  it('leaves out lines marked skip', () => {
    const d = shoppingDraftFromText('arroz 1 kg\nfeijão 1 kg')
    d.lines[0].skip = true
    expect(draftToItems(d).map(i => i.name)).toEqual(['feijão'])
  })
  it('refuses text with nothing in it', () => { expect(() => shoppingDraftFromText('  ')).toThrow(ImportError) })
})

describe('files', () => {
  it('reads a spreadsheet with a Bought column and adds up the repeated item', async () => {
    const r = items(await readShoppingBytes(fx('lista.xlsx'), 'lista.xlsx'))
    expect(r.find(i => i.name === 'Arroz')).toMatchObject({ n: 3000, unit: 'g', bought: false })
    expect(r.find(i => i.name === 'Leite')).toMatchObject({ n: 6000, unit: 'ml', bought: true })
    expect(r.find(i => i.name === 'Ovos')).toMatchObject({ n: 12, unit: 'un' })
    expect(r.find(i => i.name === 'Banana')).toMatchObject({ foodId: 'ref-banana' })
  })
  it('reads a CSV, plain JSON and our own export', async () => {
    const csv = await readShoppingBytes(enc('Produto;Quantidade;Unidade\nArroz;2;kg\nSabão;1;pacote'), 'l.csv')
    expect(draftToItems(csv).map(i => [i.name, i.n, i.unit])).toEqual([['Arroz', 2000, 'g'], ['Sabão', 1, 'pacote']])
    const js = await readShoppingBytes(enc(JSON.stringify({ items: [{ name: 'Leite', quantity: 1, unit: 'l', bought: true }, 'Pão 6 un'] })), 'l.json')
    expect(draftToItems(js)).toMatchObject([{ name: 'Leite', n: 1000, unit: 'ml', bought: true }, { name: 'Pão', n: 6, unit: 'un' }])
    const ours = await readShoppingBytes(enc(JSON.stringify({ lists: [{ name: 'Casa', items: [{ name: 'Arroz', n: 1500, unit: 'g', bought: false }] }] })), 'x.json')
    expect(draftToItems(ours)[0]).toMatchObject({ name: 'Arroz', n: 1500, unit: 'g' })
  })
  it('reads a text file with ticks, and says why it cannot read a photo or nothing', async () => {
    expect(draftToItems(await readShoppingBytes(enc('- [x] leite 1 l'), 'l.txt'))[0]).toMatchObject({ bought: true, n: 1000 })
    const code = bytes => readShoppingBytes(bytes, 'f.png').then(() => 'ok', e => e.code)
    expect(await code(enc('x'))).toBe('image')
    expect(await readShoppingBytes(enc('  '), 'l.txt').then(() => 'ok', e => e.code)).toBe('nothing-found')
  })
})

describe('into an existing list', () => {
  const list = () => {
    let S = { shoppingLists: withList({}, 'L', { name: 'Casa' }, 1), shoppingItems: {} }
    S.shoppingItems = withShopItem(S.shoppingItems, 'a', { list: 'L', name: 'Arroz', n: 1000, unit: 'g', ord: 1 }, 2)
    S.shoppingItems = withShopItem(S.shoppingItems, 'b', { list: 'L', name: 'Leite', n: 1000, unit: 'ml', ord: 2, bought: true }, 2)
    return S
  }
  it('adds amounts to a pending item of the same food and unit family, and adds the rest as new lines', () => {
    const inc = items(shoppingDraftFromText('arroz 500 g\nleite 1 l\nfeijão 1 kg\narroz 2 colheres de sopa'))
    const r = mergeIntoList(list(), 'L', inc, draftSig(shoppingDraftFromText('x 1')))
    expect(r.updates).toMatchObject([{ id: 'a', item: { n: 1500, unit: 'g' } }])
    expect(r.adds.map(i => i.name)).toEqual(['leite', 'feijão', 'arroz'])   // the milk already there is bought: a new one is needed
    expect(r.duplicate).toBe(false)
  })
  it('recognises the same content imported into the same list twice, and adds nothing', () => {
    const d = shoppingDraftFromText('arroz 500 g')
    const sig = draftSig(d)
    expect(sig).toBe(draftSig(shoppingDraftFromText('ARROZ 500 g')))
    expect(sig).not.toBe(draftSig(shoppingDraftFromText('arroz 600 g')))
    const S = list()
    S.shoppingLists = withList(S.shoppingLists, 'L', { name: 'Casa', sigs: [sig] }, 3)
    expect(mergeIntoList(S, 'L', items(d), sig)).toEqual({ adds: [], updates: [], duplicate: true })
    expect(itemsOf(S, 'L')).toHaveLength(2)
  })
})
