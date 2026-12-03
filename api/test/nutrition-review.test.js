// The diet check's engine (core/nutrition-review.js): trends from the person's own records, the
// rule-based recommendation, and the bounds. Synthetic profiles stand in for real ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewOf, weightTrend, limitsOf, nutritionPayload, KCAL_FLOOR } from '../coach/core/nutrition-review.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 1, 12);
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const dayAgo = n => iso(NOW - n * DAY);

/** A profile: weights as [daysAgo, kg] pairs, `food` as days logged each with kcal/p/c/f, plus the rest. */
function profile({ weights = [], food = null, targets, goal, unit, workouts = 0, measures = [], extra = {} } = {}) {
  const S = {
    unit: unit || 'kg',
    bodyweight: weights.map(([a, w]) => ({ d: dayAgo(a), w })),
    nutritionMeals: {}, nutritionProfile: { ...(targets || {}), ...(goal ? { goal } : {}) },
    workouts: [], measurements: measures, ...extra
  };
  if (food) {
    const { days, kcal, p, c, f, slot = 'lunch' } = food;
    for (let i = 0; i < days; i++) {
      // one food of 100 g carrying the day's figures, so the totals are exactly the figures
      S.nutritionMeals['m' + i] = { d: dayAgo(i * (food.every || 1)), slot, items: [{ name: 'x' + i, base: 'g', amt: 100, per: { kcal, p, c, f } }], _ts: 1 };
    }
  }
  for (let i = 0; i < workouts; i++) S.workouts.push({ id: 'w' + i, d: dayAgo(Math.floor((i * 27) / Math.max(workouts, 1))), entries: [{ id: 'bench', sets: [{ done: true, w: 60, r: 8 }, { done: true, w: 60, r: 8 }, { done: true, w: 60, r: 8 }] }] });
  return S;
}
// Weekly weigh-ins from 28 days ago, drifting by `perWeek` kg, with a little deterministic scatter.
const series = (start, perWeek, n = 9, step = 3.5) => Array.from({ length: n }, (_, i) => [Math.round(27 - i * step), +(start + (perWeek / 7) * (i * step) + [0.1, -0.15, 0.05, -0.1, 0.12, -0.05, 0.08, -0.12, 0][i % 9]).toFixed(1)]);
const eats = (kcal, extra = {}) => ({ days: 20, every: 1, kcal, p: Math.round(kcal * 0.075), c: Math.round(kcal * 0.11), f: Math.round(kcal * 0.03), ...extra });

test('too little data: no recommendation, and it says what is missing', () => {
  const r = reviewOf(profile({ weights: [[2, 80], [1, 80.2]], food: eats(2000, { days: 3 }), goal: 'lose', targets: { kcal: 2000 } }), NOW);
  assert.equal(r.status, 'insufficient');
  assert.deepEqual(r.missing.sort(), ['intake', 'weight']);
  assert.equal(r.advice, null);
});

test('six logged days are not a week of food, and a day that is not logged is not a day of fasting', () => {
  const r = reviewOf(profile({ weights: series(80, -0.4), food: eats(2000, { days: 6 }), goal: 'lose', targets: { kcal: 2000 } }), NOW);
  assert.equal(r.status, 'insufficient');
  assert.deepEqual(r.missing, ['intake']);
  assert.equal(r.intake, null);
});

test('a half-logged day is left out of the averages instead of read as eating little', () => {
  const S = profile({ weights: series(80, -0.4), food: eats(2000), goal: 'lose', targets: { kcal: 2000 } });
  S.nutritionMeals.half = { d: dayAgo(0.5 + 40 * 0), slot: 'snack', items: [{ name: 'b', base: 'g', amt: 100, per: { kcal: 300, p: 5, c: 40, f: 10 } }] };
  S.nutritionMeals.half.d = dayAgo(25);   // a day that otherwise has no food logged
  const r = reviewOf(S, NOW);
  assert.equal(r.intake.kcal, 2000);
  assert.ok(r.logged.partialDays >= 1);
  assert.ok(r.findings.some(f => f.id === 'partial-days'));
});

test('one odd weigh-in does not make a trend', () => {
  const flat = series(80, 0);
  flat[4] = [flat[4][0], 84.5];   // one heavy morning
  const t = weightTrend(flat.map(([a, kg]) => ({ d: dayAgo(a), kg })).sort((x, y) => (x.d < y.d ? -1 : 1)));
  assert.ok(Math.abs(t.perWeek) < 0.15, 'median of slopes ignores the outlier: ' + t.perWeek);
});

test('stalled on a loss goal for four weeks: a small, bounded cut with the reason', () => {
  const r = reviewOf(profile({ weights: series(80, 0), food: eats(2000), goal: 'lose', targets: { kcal: 2000, p: 140, c: 200, f: 60 }, workouts: 8 }), NOW);
  assert.equal(r.status, 'ready');
  assert.ok(r.findings.some(f => f.id === 'stalled'), JSON.stringify(r.findings));
  const a = r.advice;
  assert.ok(a, 'advice expected');
  assert.ok(a.deltaKcal < 0 && a.deltaKcal >= -200, 'at most 10% of 2000: ' + a.deltaKcal);
  assert.ok(a.to.kcal >= KCAL_FLOOR);
  assert.equal(a.basis, 'target');
  // the macros add up to the calories, within rounding
  assert.ok(Math.abs(a.to.p * 4 + a.to.c * 4 + a.to.f * 9 - a.to.kcal) <= 20);
});

test('losing faster than 1% of body weight a week is never answered with a deeper cut', () => {
  const r = reviewOf(profile({ weights: series(90, -1.1), food: eats(1800), goal: 'lose', targets: { kcal: 1800 } }), NOW);
  assert.ok(r.findings.some(f => f.id === 'loss-fast'));
  assert.ok(!r.advice || r.advice.deltaKcal >= 0);
  assert.ok(r.advice && r.advice.deltaKcal > 0, 'it eases: ' + JSON.stringify(r.advice));
});

test('very fast loss is a matter for a dietitian or doctor', () => {
  const r = reviewOf(profile({ weights: series(90, -1.8), food: eats(1800), goal: 'lose', targets: { kcal: 1800 } }), NOW);
  assert.ok(r.findings.some(f => f.id === 'loss-very-fast' && f.level === 'alert'));
  assert.ok(r.professional.includes('fast-loss'));
});

test('a logged intake under the floor is flagged, not "fixed", and nothing is lowered', () => {
  const r = reviewOf(profile({ weights: series(70, -0.3), food: eats(900), goal: 'lose', targets: { kcal: 1500 } }), NOW);
  assert.ok(r.findings.some(f => f.id === 'intake-low' && f.level === 'alert'));
  assert.ok(r.professional.includes('low-intake'));
  assert.equal(r.advice, null);
});

test('no target is ever suggested under the floor', () => {
  const r = reviewOf(profile({ weights: series(60, 0), food: eats(1250), goal: 'lose', targets: { kcal: 1250 } }), NOW);
  if (r.advice) assert.ok(r.advice.to.kcal >= KCAL_FLOOR);
  assert.ok(r.limits.kcal[0] >= KCAL_FLOOR);
});

test('on track: the plan is left alone, and that is said', () => {
  const r = reviewOf(profile({ weights: series(80, -0.4), food: eats(2000), goal: 'lose', targets: { kcal: 2000, p: 140, c: 200, f: 60 }, workouts: 8 }), NOW);
  assert.ok(r.findings.some(f => f.id === 'on-track'));
  assert.equal(r.advice, null);
});

test('a gain goal while losing weight asks for more food, a little', () => {
  const r = reviewOf(profile({ weights: series(70, -0.3), food: eats(2600), goal: 'gain', targets: { kcal: 2600 } }), NOW);
  assert.ok(r.findings.some(f => f.id === 'losing-on-gain' || f.id === 'stalled'));
  assert.ok(r.advice && r.advice.deltaKcal > 0 && r.advice.deltaKcal <= 300);
});

test('the weekly-rate goal the person set is the yardstick, not a default', () => {
  // a corridor of 0.1-0.3% a week; -0.4 kg a week at 80 kg is -0.5%, too fast for that corridor
  const S = profile({ weights: series(80, -0.4), food: eats(2000), goal: 'lose', targets: { kcal: 2000 }, extra: { rateGoal: { dir: 'lose', by: '%', lo: 0.1, hi: 0.3 } } });
  const r = reviewOf(S, NOW);
  assert.deepEqual([r.corridor.min, r.corridor.max, r.corridor.own], [-0.3, -0.1, true]);
  assert.ok(r.advice && r.advice.deltaKcal > 0, 'eases off: ' + JSON.stringify(r.advice));
});

test('the goal is read from the weight goal when no other is set, and unknown when nothing is', () => {
  const a = reviewOf(profile({ weights: series(80, 0), food: eats(2000), targets: { kcal: 2000 }, extra: { targetW: 74 } }), NOW);
  assert.equal(a.goal, 'lose'); assert.equal(a.goalFrom, 'weight');
  const b = reviewOf(profile({ weights: series(80, 0), food: eats(2000), targets: { kcal: 2000 } }), NOW);
  assert.equal(b.goal, null);
  assert.ok(b.missing.includes('goal'));
  assert.equal(b.advice, null, 'no goal, nothing to measure the trend against');
});

test('pounds are converted: the same body in lb reads the same', () => {
  const kg = reviewOf(profile({ weights: series(80, -0.4), food: eats(2000), goal: 'lose', targets: { kcal: 2000 } }), NOW);
  const lb = reviewOf(profile({ unit: 'lb', weights: series(80, -0.4).map(([a, w]) => [a, +(w / 0.45359237).toFixed(2)]), food: eats(2000), goal: 'lose', targets: { kcal: 2000 } }), NOW);
  assert.ok(Math.abs(kg.weight.pctPerWeek - lb.weight.pctPerWeek) < 0.02);
});

test('protein low for the training done is named; no training means no such finding', () => {
  const low = reviewOf(profile({ weights: series(80, -0.4), food: { days: 20, kcal: 2000, p: 70, c: 250, f: 70 }, goal: 'lose', targets: { kcal: 2000 }, workouts: 12 }), NOW);
  assert.ok(low.findings.some(f => f.id === 'protein-low'));
  const idle = reviewOf(profile({ weights: series(80, -0.4), food: { days: 20, kcal: 2000, p: 70, c: 250, f: 70 }, goal: 'lose', targets: { kcal: 2000 } }), NOW);
  assert.ok(!idle.findings.some(f => f.id === 'protein-low'));
});

test('waist and body fat come as context, with body fat called noisy', () => {
  const r = reviewOf(profile({ weights: series(80, 0), food: eats(2000), goal: 'lose', targets: { kcal: 2000 }, measures: [{ d: dayAgo(40), waist: 90, bodyFat: 22 }, { d: dayAgo(2), waist: 87.5, bodyFat: 21 }] }), NOW);
  assert.ok(r.findings.some(f => f.id === 'waist-change' && f.data.change === -2.5));
  assert.ok(r.findings.some(f => f.id === 'body-fat-noisy'));
});

test('limitations the person wrote add a reason to involve a professional, nothing else is presumed', () => {
  const none = reviewOf(profile({ weights: series(80, 0), food: eats(2000), goal: 'lose', targets: { kcal: 2000 } }), NOW);
  assert.deepEqual(none.professional, []);
  const some = reviewOf(profile({ weights: series(80, 0), food: eats(2000), goal: 'lose', targets: { kcal: 2000 }, extra: { coach: { profile: { limitations: 'a knee that clicks' } } } }), NOW);
  assert.deepEqual(some.professional, ['limitations']);
});

test('the bounds: calories within 15%, never under the floor; protein per kilo', () => {
  const r = reviewOf(profile({ weights: series(80, 0), food: eats(2000), goal: 'lose', targets: { kcal: 2000 } }), NOW);
  const L = limitsOf(r);
  assert.deepEqual(L.kcal, [1700, 2300]);
  assert.deepEqual(L.p, [Math.round(L.kg), Math.round(2.5 * L.kg)]);
  assert.equal(limitsOf({ weight: null, targets: null, intake: null }), null);
});

test('what the model is given has no food names and no individual days', () => {
  const S = profile({ weights: series(80, -0.4), food: eats(2000), goal: 'lose', targets: { kcal: 2000 } });
  const p = nutritionPayload(S, NOW);
  const text = JSON.stringify(p);
  assert.ok(!/"x0"|"x1"|"name"|"items"/.test(text));
  assert.equal(p.weeks.length, 4);
  assert.ok(p.weeks.some(w => w.kcal === 2000));
  assert.ok(text.length < 6000, 'compact: ' + text.length);
});

test('nothing is read from a profile with no nutrition data at all', () => {
  const r = reviewOf({ unit: 'kg' }, NOW);
  assert.equal(r.status, 'insufficient');
  assert.equal(r.advice, null);
  assert.equal(r.weight, null);
});

/* ---------- the job: payload, gate, validator ---------- */
import { build } from '../coach/core/payload.js';
import { validateNutrition, nutritionGate } from '../coach/core/nutrition-review.js';
import { attemptOnce } from '../coach/core/pipeline.js';
import { SCHEMAS } from '../coach/core/schemas.js';
import { geminiSchema } from '../coach/core/adapters/gemini.js';
import { shareOf } from '../coach/core/categories.js';

const H = 'h'.repeat(16);
const ready = (over = {}) => profile({ weights: series(80, 0), food: eats(2000), goal: 'lose', targets: { kcal: 2000, p: 140, c: 200, f: 60 }, workouts: 8, extra: { coach: { share: { nutrition: true } }, ...over } });

test('the payload carries the diet slice only when the person shares Nutrition, and nothing about exercises', () => {
  const off = build(profile({ weights: series(80, 0), food: eats(2000), goal: 'lose' }), { handle: H, kind: 'nutrition', now: NOW });
  assert.equal(off.task, 'nutrition');
  assert.equal(off.nutrition, null);
  assert.equal(shareOf({}).nutrition, false);
  const on = build(ready(), { handle: H, kind: 'nutrition', now: NOW });
  assert.equal(on.nutrition.review.status, 'ready');
  assert.ok(!('plan' in on) && !('library' in on) && !('window' in on));
});

test('not shared, or too few records: the pipeline answers itself and never asks a provider', async () => {
  let asked = 0;
  const adapter = { spawns: false, invoke: async () => { asked++; return { code: 0, text: '{}' }; } };
  const off = await attemptOnce({ adapter, cfg: {}, kind: 'nutrition', payload: build(profile({ weights: series(80, 0), food: eats(2000) }), { handle: H, kind: 'nutrition', now: NOW }) });
  assert.deepEqual([off.ok, off.nochange, off.reading], [true, true, 'not-shared']);
  const thin = await attemptOnce({ adapter, cfg: {}, kind: 'nutrition', payload: build(profile({ weights: [[1, 80]], extra: { coach: { share: { nutrition: true } } } }), { handle: H, kind: 'nutrition', now: NOW }) });
  assert.equal(thin.nochange, true);
  assert.match(thin.reading, /^insufficient:.*weight/);
  assert.equal(asked, 0);
  assert.equal(nutritionGate(build(ready(), { handle: H, kind: 'nutrition', now: NOW })), null);
});

const answer = (adjust, over = {}) => ({ coach_contract: 1, summary: 'Weight has been flat for four weeks.', situation: 's', evidence: ['0 kg a week over 27 days'], adjust, why: 'Flat weight on a loss goal.', impact: 'Look again in three weeks.', confidence: 'medium', ...over });
const payloadFor = S => build(S, { handle: H, kind: 'nutrition', now: NOW });

test('a sensible answer becomes a proposal whose period and starting targets come from the app, not the model', () => {
  const P = payloadFor(ready());
  const v = validateNutrition(answer({ kcal: 1900, p: 150, c: 177, f: 57 }, { period: { from: 'x' } }), P);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.proposal.kind, 'nutrition');
  assert.deepEqual(v.proposal.adjust.from, { kcal: 2000, p: 140, c: 200, f: 60 });
  assert.deepEqual(v.proposal.adjust.to, { kcal: 1900, p: 150, c: 177, f: 57 });
  assert.equal(v.proposal.period.to, '2026-12-01');
  assert.equal(v.proposal.professional, null);
});

test('numbers outside the safe envelope are refused with the reason, for the repair round', () => {
  const P = payloadFor(ready());
  const low = validateNutrition(answer({ kcal: 1100, p: 150, c: 100, f: 40 }), P);
  assert.equal(low.ok, false);
  assert.ok(low.errors.some(e => /adjust\.kcal 1100 is outside/.test(e)));
  const big = validateNutrition(answer({ kcal: 1650, p: 150, c: 150, f: 50 }), P);
  assert.ok(big.errors.some(e => /outside 1700-2300|one step is at most/.test(e)));
  const step = validateNutrition(answer({ kcal: 1700, p: 140, c: 150, f: 63 }), P);   // 300 kcal is allowed (15% envelope, step cap 300)
  assert.equal(step.ok, true, JSON.stringify(step));
  const sum = validateNutrition(answer({ kcal: 1900, p: 150, c: 250, f: 80 }), P);
  assert.ok(sum.errors.some(e => /add up/.test(e)));
  const part = validateNutrition(answer({ kcal: 1900 }), P);
  assert.equal(part.ok, false);
});

test('a medical statement is refused, and so is a cut while weight is already falling too fast', () => {
  const P = payloadFor(ready());
  const med = validateNutrition(answer({ kcal: 1900, p: 150, c: 177, f: 57 }, { why: 'This looks like a thyroid disorder.' }), P);
  assert.ok(med.errors.some(e => /medical statement/.test(e)));
  const fast = payloadFor(profile({ weights: series(90, -1.2), food: eats(1800), goal: 'lose', targets: { kcal: 1800, p: 140, c: 170, f: 55 }, extra: { coach: { share: { nutrition: true } } } }));
  const cut = validateNutrition(answer({ kcal: 1650, p: 140, c: 148, f: 55 }), fast);
  assert.ok(cut.errors.some(e => /do not lower the calories/.test(e)));
});

test('a reason for a professional is the app\'s to add: the model cannot clear it', () => {
  const P = payloadFor(profile({ weights: series(90, -1.8), food: eats(1800), goal: 'lose', targets: { kcal: 1800, p: 140, c: 170, f: 55 }, extra: { coach: { share: { nutrition: true } } } }));
  const v = validateNutrition(answer({ kcal: 1900, p: 140, c: 192, f: 58 }, { seeProfessional: false }), P);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(v.proposal.professional.reasons, ['fast-loss']);
});

test('"nothing to change" is a legitimate answer, and an answer with nothing in it is treated the same', () => {
  const P = payloadFor(ready());
  assert.deepEqual(validateNutrition({ coach_contract: 1, nochange: true, reading: 'On track.' }, P), { ok: true, nochange: true, reading: 'On track.' });
  const empty = validateNutrition(answer(undefined), P);
  assert.equal(empty.nochange, true);
});

test('an answer missing its reasoning is sent back', () => {
  const P = payloadFor(ready());
  const v = validateNutrition({ coach_contract: 1, summary: 'ok', adjust: { kcal: 1900, p: 150, c: 177, f: 57 } }, P);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some(e => /why is required/.test(e)) && v.errors.some(e => /evidence/.test(e)));
});

test('through the pipeline: a good answer becomes a pending-ready result, a bad one gets one repair round', async () => {
  const P = payloadFor(ready());
  const good = JSON.stringify(answer({ kcal: 1900, p: 150, c: 177, f: 57 }));
  const bad = JSON.stringify(answer({ kcal: 1000, p: 150, c: 100, f: 40 }));
  const seen = [];
  const adapter = { spawns: false, invoke: async o => { seen.push(o.schema ? 'schema' : 'flat'); return { code: 0, text: seen.length === 1 ? bad : good }; } };
  const first = await attemptOnce({ adapter, cfg: {}, kind: 'nutrition', payload: P }, null);
  assert.equal(first.ok, false); assert.equal(first.repairable, true);
  const second = await attemptOnce({ adapter, cfg: {}, kind: 'nutrition', payload: P }, { previous: first.raw, errors: first.errors });
  assert.equal(second.ok, true);
  assert.equal(second.result.adjust.to.kcal, 1900);
  assert.deepEqual(seen, ['schema', 'schema']);
});

test('the schema survives Gemini\'s response-schema rules', () => {
  assert.ok(geminiSchema(SCHEMAS.nutrition));
});
