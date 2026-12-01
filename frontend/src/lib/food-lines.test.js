import { describe, it, expect } from 'vitest'
import { readFoodLine, readNumber, readUnit, readMealHeading, readDayHeading, readTime, splitFoods, readMealText, readListText, fold } from './food-lines.js'

describe('numbers', () => {
  it('reads decimals with a comma or a point, fractions, mixed numbers, glyphs and words', () => {
    expect(readNumber('1,5')).toBe(1.5)
    expect(readNumber('1.5')).toBe(1.5)
    expect(readNumber('1/2')).toBe(0.5)
    expect(readNumber('1 1/2')).toBe(1.5)
    expect(readNumber('½')).toBe(0.5)
    expect(readNumber('meia')).toBe(0.5)
    expect(readNumber('dois')).toBe(2)
    expect(readNumber('1.250,5')).toBe(1250.5)
    expect(readNumber('abc')).toBeNull()
  })
})

describe('units', () => {
  it('knows mass and volume apart from pieces and household measures', () => {
    expect(readUnit('g').kind).toBe('g')
    expect(readUnit('kg').kind).toBe('g')
    expect(readUnit('ml').kind).toBe('ml')
    expect(readUnit('litros').kind).toBe('ml')
    expect(readUnit('fatias')).toEqual({ unit: 'fatia', kind: 'count' })
    expect(readUnit('colheres de sopa')).toEqual({ unit: 'colher de sopa', kind: 'home' })
    expect(readUnit('xícara')).toEqual({ unit: 'xícara', kind: 'home' })
    expect(readUnit('banana')).toBeNull()
  })
})

describe('one food line', () => {
  const r = l => readFoodLine(l)
  it('reads the quantity first or last, with a separator or none', () => {
    expect(r('2 fatias de pão integral')).toMatchObject({ name: 'pão integral', n: 2, unit: 'fatia', kind: 'count' })
    expect(r('Arroz - 100 g')).toMatchObject({ name: 'Arroz', n: 100, unit: 'g', amt: 100 })
    expect(r('Arroz integral: 4 colheres de sopa')).toMatchObject({ name: 'Arroz integral', n: 4, unit: 'colher de sopa', kind: 'home' })
    expect(r('Iogurte natural 170 g')).toMatchObject({ name: 'Iogurte natural', amt: 170 })
    expect(r('Frango grelhado 150g (sem pele)')).toMatchObject({ name: 'Frango grelhado', amt: 150, note: 'sem pele' })
    expect(r('1/2 xícara de aveia')).toMatchObject({ name: 'aveia', n: 0.5, unit: 'xícara' })
  })
  it('brings kg and l to g and ml, and nothing across mass and volume', () => {
    expect(r('1,5 kg de batata')).toMatchObject({ n: 1500, unit: 'g', amt: 1500 })
    expect(r('leite 1 l')).toMatchObject({ n: 1000, unit: 'ml', amt: 1000 })
    expect(r('leite 200 g')).toMatchObject({ unit: 'g', kind: 'g' })   // stays grams: the reader never turns it into ml
  })
  it('reads a bare count as pieces and no quantity as none', () => {
    expect(r('2 ovos')).toMatchObject({ name: 'ovos', n: 2, unit: 'un', kind: 'count' })
    expect(r('Banana')).toMatchObject({ n: null, uncertain: ['no-quantity'] })
  })
  it('keeps the other option of an "ou" line in the note and flags it', () => {
    const x = r('Pão ou tapioca')
    expect(x.name).toBe('Pão')
    expect(x.note).toBe('ou tapioca')
    expect(x.uncertain).toContain('alternative')
  })
  it('flags a range and uses its first number', () => {
    const x = r('100-150 g de frango')
    expect(x.amt).toBe(100)
    expect(x.uncertain).toContain('range')
  })
  it('reads a ticked or unticked box', () => {
    expect(r('[x] leite 1 l').checked).toBe(true)
    expect(r('[ ] arroz 2 kg').checked).toBe(false)
    expect(r('☑ ovos 12').checked).toBe(true)
    expect(r('arroz 2 kg').checked).toBeNull()
  })
  it('keeps the original text and drops list bullets and numbers', () => {
    expect(r('- 2 fatias de pão').raw).toBe('2 fatias de pão')
    expect(r('3) Queijo 30 g')).toMatchObject({ name: 'Queijo', amt: 30 })
  })
  it('returns null for an empty line', () => { expect(r('  ')).toBeNull(); expect(r('-')).toBeNull() })
})

describe('headings', () => {
  it('reads meal headings with their hour', () => {
    expect(readMealHeading('Café da manhã (07:00)')).toEqual({ slot: 'breakfast', label: '', time: '07:00' })
    expect(readMealHeading('07:30 - Lanche da manhã')).toEqual({ slot: 'snack', label: 'Lanche da manhã', time: '07:30' })
    expect(readMealHeading('Almoço às 12h30')).toEqual({ slot: 'lunch', label: '', time: '12:30' })
    expect(readMealHeading('Jantar:')).toEqual({ slot: 'dinner', label: '', time: '' })
    expect(readMealHeading('Pré-treino 16h')).toMatchObject({ slot: 'snack', label: 'Pré-treino', time: '16:00' })
    expect(readMealHeading('Dinner')).toMatchObject({ slot: 'dinner' })
  })
  it('does not take a food or a sentence for a heading', () => {
    expect(readMealHeading('Arroz 100 g')).toBeNull()
    expect(readMealHeading('Almoço de domingo na casa da vovó')).toBeNull()
    expect(readMealHeading('Lanche 2 fatias de pão')).toBeNull()
  })
  it('reads weekdays', () => {
    expect(readDayHeading('Segunda')).toBe(1)
    expect(readDayHeading('Terça-feira:')).toBe(2)
    expect(readDayHeading('Sábado')).toBe(6)
    expect(readDayHeading('Segunda opção de lanche')).toBeNull()
  })
  it('reads a time', () => {
    expect(readTime('às 7h')).toBe('07:00')
    expect(readTime('12:30')).toBe('12:30')
    expect(readTime('sem hora')).toBe('')
    expect(readTime('25:00')).toBe('')
  })
})

describe('several foods on one line', () => {
  it('splits on commas and semicolons outside brackets and keeps decimal commas', () => {
    expect(splitFoods('Pão (2 fatias, integral), queijo minas 30 g; café sem açúcar')).toEqual(['Pão (2 fatias, integral)', 'queijo minas 30 g', 'café sem açúcar'])
    expect(splitFoods('1,5 kg arroz')).toEqual(['1,5 kg arroz'])
  })
  it('gives a piece that is only a quantity back to the food before it', () => {
    expect(splitFoods('Banana, 1 unidade')).toEqual(['Banana, 1 unidade'])
  })
})

describe('a meal plan text', () => {
  const T = `Plano alimentar - João
Segunda
Café da manhã (07:00)
- 2 fatias de pão integral
- Queijo minas 30 g
Obs: trocar o queijo por ricota se preferir
Almoço 12:30
Arroz integral - 100 g
Frango grelhado 150 g
Frango grelhado 150 g
Terça
Jantar
Omelete de 2 ovos`
  it('finds days, meals, hours, foods and notes, and counts a repeated line once', () => {
    const r = readMealText(T)
    expect(r.title).toBe('Plano alimentar - João')
    expect(r.weekly).toBe(true)
    expect(r.days.map(d => d.day)).toEqual([1, 2])
    const [b, l] = r.days[0].meals
    expect(b).toMatchObject({ slot: 'breakfast', time: '07:00', note: 'trocar o queijo por ricota se preferir' })
    expect(b.items.map(i => i.name)).toEqual(['pão integral', 'Queijo minas'])
    expect(l.items).toHaveLength(2)
    expect(r.repeated).toBe(1)
  })
  it('keeps foods that come before any heading, marked unassigned', () => {
    const r = readMealText('Arroz 100 g\nFeijão 80 g')
    expect(r.days[0].meals[0].unassigned).toBe(true)
    expect(r.days[0].meals[0].items).toHaveLength(2)
  })
  it('finds nothing in text with no foods', () => { expect(readMealText('').days).toEqual([]) })
})

describe('a shopping text', () => {
  it('reads sections, ticks, quantities and several items per line', () => {
    const r = readListText('Hortifruti:\n[x] 2 kg banana\n[ ] tomate 500 g\nLaticínios:\nLeite 2 l; ovos 12')
    expect(r.map(i => [i.section, i.name, i.checked])).toEqual([['Hortifruti', 'banana', true], ['Hortifruti', 'tomate', false], ['Laticínios', 'Leite', null], ['Laticínios', 'ovos', null]])
  })
})

describe('fold', () => { it('drops accents and case, one character for one', () => { expect(fold('Feijão Çá')).toBe('feijao ca') }) })
