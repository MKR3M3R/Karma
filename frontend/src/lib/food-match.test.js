import { describe, it, expect } from 'vitest'
import { matchFood, tokensOf } from './food-match.js'
import { withFood } from './nutrition.js'

describe('matching a written name to a food', () => {
  it('chooses a food only when the words agree, ignoring accents, case, plurals and little words', () => {
    expect(matchFood({}, 'Arroz branco cozido').level).toBe('exact')
    expect(matchFood({}, 'ARROZ BRANCO COZIDO').food.id).toBe('ref-rice-white')
    expect(matchFood({}, 'maçã').food.id).toBe('ref-apple')
    expect(matchFood({}, 'Feijão preto').level).toBe('likely')
    expect(matchFood({}, 'whole milk').food.id).toBe('ref-milk-whole')
  })
  it('offers, and does not choose, when it is not sure', () => {
    for (const name of ['arroz', 'ovo', 'Peito de frango grelhado']) {
      const m = matchFood({}, name)
      expect(m.level).toBe('candidates')
      expect(m.food).toBeNull()
      expect(m.candidates.length).toBeGreaterThan(0)
    }
  })
  it('finds nothing for what is not in the catalogue', () => {
    expect(matchFood({}, 'Salada à vontade')).toEqual({ level: 'none', food: null, candidates: [] })
    expect(matchFood({}, '').level).toBe('none')
  })
  it('prefers your own food over a reference one with the same name', () => {
    const S = { nutritionFoods: withFood({}, 'mine', { name: 'Banana', base: 'g', kcal: 90, p: 1, c: 23, f: 0.3 }, 5) }
    const m = matchFood(S, 'banana')
    expect(m.level).toBe('exact')
    expect(m.food.id).toBe('mine')
  })
  it('keeps the words that carry meaning', () => {
    expect([...tokensOf('Pão de queijo com ovos')].sort()).toEqual(['ovo', 'pao', 'queijo'])
  })
})
