// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  readMealPlanBytes, draftFromText, draftFromRows, draftFromJSON, matchDraft, draftToPlans, checkDuplicates, planSignature, lineEntry, draftSummary,
  columnsOf, foodFromCells, kindOf, ImportError,
} from './nutrition-import.js'
import { withPlan, plansOf, readPlan, exportNutrition, itemFromFood, foodById, withFood } from './nutrition.js'

const fx = name => new Uint8Array(readFileSync(new URL('./fixtures/nutrition-import/' + name, import.meta.url)))
const enc = s => new TextEncoder().encode(s)
const S0 = {}
const build = (S, draft) => draftToPlans(S, matchDraft(S, draft)).plans

describe('what a file is', () => {
  it('goes by the first bytes and the name', () => {
    expect(kindOf('a.pdf')).toBe('pdf')
    expect(kindOf('a.xlsx', enc('PK\x03\x04'))).toBe('xlsx')
    expect(kindOf('a.docx', enc('PK\x03\x04'))).toBe('docx')
    expect(kindOf('a.csv')).toBe('csv')
    expect(kindOf('a.JSON')).toBe('json')
    expect(kindOf('foto.jpg')).toBe('image')
    expect(kindOf('x', new Uint8Array([0xff, 0xd8, 0xff]))).toBe('image')
    expect(kindOf('a.xls')).toBe('unknown')
  })
})

describe('text', () => {
  const T = 'Plano da Ana\nCafé da manhã 07:00\n2 fatias de pão integral\nArroz branco cozido 100 g\nAlmoço 12:30\nFeijão preto cozido: 4 colheres de sopa\nObs: sem sal'
  it('becomes a draft of meals with hours, foods and the original line', () => {
    const d = draftFromText(T, { file: 'plano.txt' })
    expect(d.plans[0].name).toBe('Plano da Ana')
    expect(d.plans[0].meals.map(m => [m.slot, m.time])).toEqual([['breakfast', '07:00'], ['lunch', '12:30']])
    expect(d.plans[0].meals[0].lines[0]).toMatchObject({ name: 'pão integral', raw: '2 fatias de pão integral', n: 2, unit: 'fatia' })
    expect(d.plans[0].meals[1].note).toBe('sem sal')
  })
  it('splits a weekly text into one plan per day', () => {
    const d = draftFromText('Segunda\nAlmoço\nArroz 100 g\nTerça\nJantar\nSopa', { fallbackName: 'Semana' })
    expect(d.plans.map(p => p.name)).toEqual(['Semana · Segunda', 'Semana · Terça'])
  })
  it('refuses text with no lines at all, and keeps any other line for the review', () => {
    expect(() => draftFromText('  \n \n')).toThrow(ImportError)
    expect(draftFromText('olá').plans[0].meals[0]).toMatchObject({ unassigned: true })
  })
})

describe('relating to the catalogue and counting', () => {
  it('counts grams of a food whose figures are per 100 g, and keeps the rest as written', () => {
    const [plan] = build(S0, draftFromText('Almoço\nArroz branco cozido 100 g\nFeijão preto cozido 4 colheres de sopa\nPeito de frango grelhado 150 g\nSalada à vontade'))
    const meal = plan.meals[0]
    expect(meal.items).toHaveLength(1)
    expect(meal.items[0]).toMatchObject({ name: 'Arroz branco cozido', amt: 100, foodId: 'ref-rice-white' })
    // spoons are never turned into grams; an unsure food match is not chosen; no quantity stays no quantity
    expect(meal.loose.map(l => l.name)).toEqual(['Feijão preto cozido', 'Peito de frango grelhado', 'Salada à vontade'])
    expect(meal.loose[0]).toMatchObject({ n: 4, unit: 'colher de sopa', raw: 'Feijão preto cozido 4 colheres de sopa' })
    expect(meal.loose[1]).toMatchObject({ n: 150, unit: 'g' })
  })
  it('never converts mass into volume: 200 g of a food counted per 100 ml is kept as written', () => {
    const d = matchDraft(S0, draftFromText('Almoço\nLeite integral 200 g'))
    expect(d.plans[0].meals[0].lines[0].foodId).toBe('ref-milk-whole')
    const e = lineEntry(S0, d.plans[0].meals[0].lines[0])
    expect(e.item).toBeUndefined()
    expect(e.loose).toMatchObject({ n: 200, unit: 'g' })
    expect(e.loose.note).toContain('≠')
    const ml = lineEntry(S0, matchDraft(S0, draftFromText('Almoço\nLeite integral 200 ml')).plans[0].meals[0].lines[0])
    expect(ml.item).toMatchObject({ amt: 200, base: 'ml' })
  })
  it('lets a reviewed line become counted when the person gives a food and grams', () => {
    const d = matchDraft(S0, draftFromText('Almoço\n2 ovos'))
    const line = d.plans[0].meals[0].lines[0]
    expect(lineEntry(S0, line).loose).toBeDefined()
    Object.assign(line, { foodId: 'ref-egg', amt: 100, kind: 'g', n: 100, unit: 'g' })
    expect(lineEntry(S0, line).item).toMatchObject({ foodId: 'ref-egg', amt: 100 })
  })
  it('keeps an item chosen in the review as it is, figures included', () => {
    const item = itemFromFood(foodById(S0, 'ref-banana'), 120)
    const d = matchDraft(S0, draftFromText('Lanche\nbanana'))
    d.plans[0].meals[0].lines[0].item = item
    expect(build(S0, d)[0].meals[0].items[0]).toMatchObject({ amt: 120, foodId: 'ref-banana' })
  })
  it('uses your own foods first', () => {
    const S = { nutritionFoods: withFood({}, 'mine', { name: 'Pão integral', base: 'g', kcal: 250, p: 10, c: 45, f: 3 }, 1) }
    const [plan] = build(S, draftFromText('Café\nPão integral 50 g'))
    expect(plan.meals[0].items[0]).toMatchObject({ foodId: 'mine', amt: 50 })
  })
  it('leaves out lines marked skip and meals left empty', () => {
    const d = matchDraft(S0, draftFromText('Café\nBanana 100 g\nAlmoço\nArroz 100 g'))
    d.plans[0].meals[1].lines[0].skip = true
    expect(draftToPlans(S0, d).plans[0].meals).toHaveLength(1)
  })
})

describe('tables', () => {
  const rows = [['Refeição', 'Horário', 'Alimento', 'Quantidade', 'Unidade', 'Observação'],
    ['Café da manhã', '07:00', 'Banana', '100', 'g', ''], ['Café da manhã', '07:00', 'Pão integral', '2', 'fatias', 'tostado'], ['Jantar', '19:30', 'Omelete', '2', 'ovos', ''], ['Jantar', '19:30', 'Sal', '', '', '']]
  it('reads columns by name, in English or Portuguese, and joins rows of the same meal', () => {
    expect(columnsOf(['Meal', 'Time', 'Food', 'Qty', 'Unit'])).toMatchObject({ meal: 0, time: 1, food: 2, qty: 3, unit: 4 })
    const d = draftFromRows(rows)
    expect(d.plans[0].meals.map(m => [m.slot, m.time, m.lines.length])).toEqual([['breakfast', '07:00', 2], ['dinner', '19:30', 2]])
    expect(d.plans[0].meals[0].lines[1]).toMatchObject({ name: 'Pão integral', n: 2, unit: 'fatia', note: 'tostado' })
    expect(d.plans[0].meals[0].lines[1].raw).toBe('Café da manhã | 07:00 | Pão integral | 2 | fatias | tostado')
  })
  it('keeps a number with a unit it does not know as pieces, and a bare number as unitless', () => {
    expect(foodFromCells('Omelete', '2', 'ovos')).toMatchObject({ n: 2, unit: 'ovos', kind: 'count' })
    expect(foodFromCells('Omelete', '2', '')).toMatchObject({ n: 2, unit: null, uncertain: expect.arrayContaining(['no-unit']) })
    expect(foodFromCells('Arroz 100 g', '', '')).toMatchObject({ amt: 100 })
  })
  it('finds no table without a food column', () => { expect(draftFromRows([['a', 'b'], ['1', '2']])).toBeNull() })
})

describe('json', () => {
  it('reads a plain meal-plan document', () => {
    const d = draftFromJSON({ name: 'Cutting', meals: [{ name: 'Almoço', time: '12:00', items: [{ food: 'Arroz branco cozido', quantity: 100, unit: 'g' }, 'Salada'] }] })
    expect(d.plans[0]).toMatchObject({ name: 'Cutting' })
    expect(d.plans[0].meals[0]).toMatchObject({ slot: 'lunch', time: '12:00' })
    expect(d.plans[0].meals[0].lines.map(l => l.name)).toEqual(['Arroz branco cozido', 'Salada'])
  })
  it('is not a plan when there are no meals', () => { expect(draftFromJSON({ hello: 1 })).toBeNull(); expect(draftFromJSON(5)).toBeNull() })
  it('round-trips our own export: same plans, same figures, seen as already saved', async () => {
    const rice = itemFromFood(foodById(S0, 'ref-rice-white'), 100)
    const S = { nutritionPlans: withPlan({}, 'p1', { name: 'Meu plano', meals: [{ slot: 'lunch', label: 'Almoço leve', time: '12:30', note: 'sem sal', items: [rice], loose: [{ name: 'Salada', n: 1, unit: 'prato' }] }] }, 1) }
    const doc = exportNutrition(S)
    const d = await readMealPlanBytes(enc(JSON.stringify(doc)), 'karma-nutrition.json')
    const [plan] = draftToPlans(S0, d).plans
    expect(plan.meals[0]).toMatchObject({ slot: 'lunch', label: 'Almoço leve', time: '12:30', note: 'sem sal' })
    expect(plan.meals[0].items[0]).toMatchObject({ foodId: 'ref-rice-white', amt: 100, per: rice.per })
    expect(plan.meals[0].loose[0]).toMatchObject({ name: 'Salada', n: 1, unit: 'prato' })
    expect(checkDuplicates(S, [plan])[0].status).toBe('same')
  })
})

describe('files', () => {
  it('reads a spreadsheet, a Word file and both kinds of PDF into the same plan', async () => {
    for (const f of ['plano.xlsx', 'plano.docx', 'plano-simples.pdf', 'plano-libreoffice.pdf']) {
      const d = matchDraft(S0, await readMealPlanBytes(fx(f), f))
      const [plan] = draftToPlans(S0, d).plans
      const lunch = plan.meals.find(m => m.slot === 'lunch')
      expect(lunch.time, f).toBe('12:30')
      expect(lunch.items.some(i => i.foodId === 'ref-rice-white' && i.amt === 100), f).toBe(true)
    }
  })
  it('reads a CSV (semicolons, Windows-1252 accents) and a text file', async () => {
    const csv = 'Refeição;Horário;Alimento;Quantidade;Unidade\nAlmoço;12:00;Banana;120;g\n'
    const d = await readMealPlanBytes(enc(csv), 'plano.csv')
    expect(d.plans[0].meals[0].lines[0]).toMatchObject({ name: 'Banana', amt: 120 })
    const latin = Uint8Array.from([...'Almo\xe7o\nArroz 100 g'].map(c => c.charCodeAt(0)))
    expect((await readMealPlanBytes(latin, 'a.txt')).plans[0].meals[0].slot).toBe('lunch')
  })
  it('names why it cannot read a photo, a scan, an unknown type, a bad JSON and empty content', async () => {
    const code = async (bytes, name) => readMealPlanBytes(bytes, name).then(() => 'ok', e => e.code)
    expect(await code(enc('x'), 'foto.png')).toBe('image')
    expect(await code(new Uint8Array([0xff, 0xd8, 0xff, 0]), 'foto')).toBe('image')
    expect(await code(enc('x'), 'a.xls')).toBe('unsupported')
    expect(await code(enc('{nope'), 'a.json')).toBe('bad-file')
    expect(await code(enc('{"a":1}'), 'a.json')).toBe('nothing-found')
    expect(await code(enc('%PDF-1.4\ntrailer << >>'), 'a.pdf')).toBe('scan')
    expect(await code(enc('  \n  '), 'a.txt')).toBe('nothing-found')
    expect(await code(new Uint8Array([1, 2, 3, 4]), 'a.xlsx')).toBe('bad-file')
  })
})

describe('not adding a plan twice, not overwriting one', () => {
  const draft = () => matchDraft(S0, draftFromText('Plano X\nAlmoço\nArroz branco cozido 100 g'))
  it('saves a plan, recognises its content next time, and saves a same-name different plan under a new name', () => {
    const [plan] = draftToPlans(S0, draft()).plans
    let first = checkDuplicates(S0, [plan])
    expect(first[0]).toMatchObject({ status: 'new', name: 'Plano X' })
    const S = { nutritionPlans: withPlan({}, 'a', { ...plan, name: first[0].name }, 1) }
    expect(plansOf(S)[0].imported.sig).toBe(plan.imported.sig)
    expect(checkDuplicates(S, [plan])[0].status).toBe('same')
    const other = draftToPlans(S0, matchDraft(S0, draftFromText('Plano X\nAlmoço\nArroz branco cozido 200 g'))).plans[0]
    expect(checkDuplicates(S, [other])[0]).toMatchObject({ status: 'name', name: 'Plano X (2)' })
    // the one already saved is untouched
    expect(plansOf(S)[0].meals[0].items[0].amt).toBe(100)
  })
  it('gives the same content the same signature whatever the name, and other content another', () => {
    const a = draftToPlans(S0, draft()).plans[0]
    const b = { ...a, name: 'Outro nome' }
    expect(planSignature(a)).toBe(planSignature(b))
    expect(planSignature(draftToPlans(S0, matchDraft(S0, draftFromText('Almoço\nArroz branco cozido 101 g'))).plans[0])).not.toBe(planSignature(a))
  })
  it('gives free names to two plans with the same name in one file', () => {
    const p = draftToPlans(S0, draft()).plans[0]
    const r = checkDuplicates(S0, [p, { ...p, imported: { sig: 'zzzz' } }])
    expect(r.map(x => x.name)).toEqual(['Plano X', 'Plano X (2)'])
  })
})

describe('what is stored', () => {
  it('comes back from readPlan with hours, names, notes and the foods kept as written', () => {
    const d = matchDraft(S0, draftFromText('Plano Y\nPré-treino 16h\nBanana 100 g\n1 scoop de whey\nObs: antes de treinar'))
    const [plan] = draftToPlans(S0, d).plans
    const back = readPlan(plan)
    expect(back.meals[0]).toMatchObject({ slot: 'snack', label: 'Pré-treino', time: '16:00', note: 'antes de treinar' })
    expect(back.meals[0].loose[0]).toMatchObject({ name: 'whey', n: 1, unit: 'medida', raw: '1 scoop de whey' })
    expect(back.imported.at).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('counts what a draft holds', () => {
    const d = matchDraft(S0, draftFromText('Almoço\nArroz branco cozido 100 g\nSalada'))
    expect(draftSummary(S0, d)).toMatchObject({ meals: 1, lines: 2, counted: 1, kept: 1 })
  })
})
