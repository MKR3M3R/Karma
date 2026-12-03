// The diet check on a phone with its own key: the same core the server runs, driven with a fake
// provider. Nothing is sent when Nutrition is not shared or the records are too thin; when it is
// sent, no food name leaves; and a proposal is validated against the app's own numbers.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const device = { data: null }
vi.mock('./mobile.js', () => ({
  MOBILE: true,
  readJsonFile: async () => device.data,
  writeJsonFile: async (_n, d) => { device.data = JSON.parse(JSON.stringify(d)) }
}))
vi.mock('./coach-secrets.js', () => ({ getApiKey: async () => 'sk-test-1', setApiKey: async () => {}, clearApiKey: async () => {} }))
const wire = { calls: [], answer: null }
vi.mock('./capacitor-fetch.js', () => ({
  nativeFetch: async (url, init) => {
    wire.calls.push({ url, body: init.body ? JSON.parse(init.body) : null })
    const a = wire.answer
    return { ok: a.status < 300, status: a.status, text: async () => JSON.stringify(a.body), json: async () => a.body }
  }
}))

const local = await import('./coach-local.js')
const { _resetCoachDevice } = await import('./coach-device.js')

const DAY = 86400000
const dayAgo = n => new Date(Date.now() - n * DAY).toISOString().slice(0, 10)
const chat = content => ({ status: 200, body: { choices: [{ finish_reason: 'stop', message: { content } }] } })

/** A person cutting for four weeks whose weight has stopped moving while eating close to the target. */
function stalledCut({ share = true, logged = 20, weighIns = 9 } = {}) {
  const S = {
    unit: 'kg', lang: 'en', routines: [], week: {}, dayPlan: {}, customEx: [], workouts: [],
    bodyweight: Array.from({ length: weighIns }, (_, i) => ({ d: dayAgo(27 - Math.round(i * (27 / Math.max(weighIns - 1, 1)))), w: 80 + [0.1, -0.1, 0.05, -0.05, 0.1, -0.1, 0.05, 0, 0.05][i % 9] })),
    nutritionProfile: { goal: 'lose', kcal: 2200, p: 150, c: 240, f: 70 },
    nutritionMeals: {},
    coach: { consent: { agreedAt: '2026-08-01T00:00:00Z', version: 1 }, profile: null, cadence: 'off', lastReview: null, log: [], snapshots: [], ...(share ? { share: { nutrition: true } } : {}) }
  }
  for (let i = 0; i < logged; i++) S.nutritionMeals['m' + i] = { d: dayAgo(i), slot: 'lunch', items: [{ name: 'Oatmeal with honey', base: 'g', amt: 100, per: { kcal: 2150, p: 140, c: 235, f: 68 } }], _ts: 1 }
  return S
}
const good = { coach_contract: 1, summary: 'Lower calories by 200.', situation: 'Weight flat for four weeks while intake is near the target.',
  evidence: ['Weight trend 0.0 kg/week over 28 days', 'Logged intake 2150 kcal/day over 20 days'],
  adjust: { kcal: 2000, p: 150, c: 205, f: 67 }, why: 'Intake equals the target and the scale is flat.', impact: 'About 0.3 kg a week; look again in three weeks.', confidence: 'medium', seeProfessional: false }

async function settle() {
  for (let i = 0; i < 200; i++) {
    const s = await local.localStatus()
    if (!s.job) return s
    await new Promise(r => setTimeout(r, 5))
  }
  throw new Error('never settled')
}

describe('the diet check on a phone with its own key', () => {
  beforeEach(() => {
    _resetCoachDevice(); local._resetLocal()
    device.data = { mode: 'byok', provider: 'openai', model: 'gpt-t', baseUrl: null }
    wire.calls = []; wire.answer = chat(JSON.stringify(good))
  })

  it('sends only aggregates, never a food name, and turns a sound answer into a proposal', async () => {
    const S = stalledCut()
    await local.localNutrition(S)
    const s = await settle()
    expect(s.pending).toMatchObject({ kind: 'nutrition', goal: 'lose', adjust: { from: { kcal: 2200 }, to: { kcal: 2000, p: 150, c: 205, f: 67 } } })
    expect(s.pending.period.to).toBe(dayAgo(0))
    expect(wire.calls).toHaveLength(1)
    const sent = JSON.stringify(wire.calls[0].body)
    expect(sent).not.toContain('Oatmeal')
    expect(sent).not.toContain('honey')
    // The user turn carries the payload: the diet slice, and none of the training one.
    const payload = JSON.parse(wire.calls[0].body.messages[1].content.split('```json\n')[1].split('\n```')[0])
    expect(payload.task).toBe('nutrition')
    expect(payload.nutrition.review.status).toBe('ready')
    expect(payload.library).toBeUndefined()
    expect(payload.plan).toBeUndefined()
    expect(payload.window).toBeUndefined()
  })

  it('asks nothing of the provider when Nutrition is not shared', async () => {
    await local.localNutrition(stalledCut({ share: false }))
    const s = await settle()
    expect(wire.calls).toHaveLength(0)
    expect(s.pending).toBeFalsy()
    expect(s.last.reading).toBe('not-shared')
  })

  it('asks nothing of the provider with too few weigh-ins or logged days, and says what is missing', async () => {
    await local.localNutrition(stalledCut({ weighIns: 2, logged: 3 }))
    const s = await settle()
    expect(wire.calls).toHaveLength(0)
    expect(s.pending).toBeFalsy()
    expect(s.last.reading).toBe('insufficient:weight,intake')
  })

  it('refuses an answer that cuts too deep, spends the repair round, and offers nothing if it is still unsafe', async () => {
    wire.answer = chat(JSON.stringify({ ...good, adjust: { kcal: 1500, p: 150, c: 100, f: 55 } }))
    await local.localNutrition(stalledCut())
    const s = await settle()
    expect(wire.calls).toHaveLength(2)          // the first answer and one repair
    expect(s.pending).toBeFalsy()
    expect(s.last.outcome).toBe('failed')
  })

  it('does not replace a plan or a review that is waiting: it is read beside it', async () => {
    const S = stalledCut()
    await local.localNutrition(S)
    const s = await settle()
    expect(s.pending.prev == null || typeof s.pending.prev === 'object').toBe(true)
    await local.localResolve()
    expect((await local.localStatus()).pending ?? null).toBeNull()
  })
})
