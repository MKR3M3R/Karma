/* The diet check: what the person's own records say about how their body and their food have
 * moved together, and the smallest sensible change to their nutrition targets.
 *
 * Pure and dependency-free, like the rest of core/: the server, the phone and the tests all run
 * this same file, and no clock is read (`now` is handed in). It does three jobs.
 *
 *   reviewOf(S, now)    the facts (weight trend, measurements, what was logged, training load, the
 *                       current targets) and, when there is enough to say anything, a rule-based
 *                       recommendation. This is the answer when no AI provider is set up, and it is
 *                       the ground the AI's answer is checked against.
 *   limitsOf(review)    the bounds any suggested target must stay inside, wherever it came from.
 *   nutritionPayload()  the compact slice the model is given (only when the person shares it).
 *
 * What it will not do: invent a record (a missing day is a missing day, never "ate nothing"),
 * conclude from a handful of weigh-ins, ask for less than 1,200 kcal, move a calorie target more
 * than 15% in one step, or call anything a diagnosis. Where something is outside what an app can
 * judge it says so and points to a dietitian or doctor (`professional`).
 *
 * Reads the profile's state directly (S.bodyweight, S.measurements, S.nutritionMeals,
 * S.nutritionProfile, S.workouts, S.targetW, S.rateGoal); weights are in the profile's own unit
 * (S.unit) and are converted to kilograms here, so every number the model sees is in kg.
 */

const DAY = 86400000;
const WEEK = 7;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const list = v => (Array.isArray(v) ? v : []);
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = v => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? n : NaN; };
const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };
const LB_TO_KG = 0.45359237;

export const WINDOW_DAYS = 28;
/** Weigh-ins needed before a trend means anything: this many, over at least this many days. */
export const MIN_WEIGH_INS = 4;
export const MIN_WEIGH_SPAN_DAYS = 14;
/** Days with food logged (and plausibly complete) before an average intake means anything. */
export const MIN_LOGGED_DAYS = 7;
/** Below this many kcal a day, nothing here suggests a target, whatever the goal. */
export const KCAL_FLOOR = 1200;
/** One suggestion moves the calorie target by at most this share of where it stands, and by at most MAX_STEP_KCAL. */
export const MAX_STEP_PCT = 0.10;
export const MAX_STEP_KCAL = 300;
/** The hard envelope around a baseline that no suggestion may leave (validator). */
export const ENVELOPE_PCT = 0.15;
/** Body-weight loss faster than this share of body weight a week is flagged; far faster needs a professional. */
export const FAST_LOSS_PCT = 1.0;
export const VERY_FAST_LOSS_PCT = 1.5;
const KCAL_PER_KG = 7700;
// The rate a goal aims for when the person has not set a corridor (% of body weight a week).
const DEFAULT_CORRIDOR = { lose: [-1.0, -0.25], gain: [0.1, 0.5], maintain: [-0.25, 0.25] };

/* ------------------------------------------------------------ small readers ---- */

const kgOf = (S, w) => (S && S.unit === 'lb' ? w * LB_TO_KG : w);

/** Weigh-ins in [from, to] as { d, kg }, oldest first, one per day (the day's mean when there are several). */
function weighIns(S, from, to) {
  const byDay = new Map();
  for (const b of list(S && S.bodyweight)) {
    const d = typeof b?.d === 'string' ? b.d.slice(0, 10) : '';
    const w = fin(b?.w);
    if (!ISO.test(d) || d < from || d > to || !(w > 20 / (S.unit === 'lb' ? LB_TO_KG : 1)) || !(kgOf(S, w) < 400)) continue;
    byDay.set(d, [...(byDay.get(d) || []), kgOf(S, w)]);
  }
  return [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([d, v]) => ({ d, kg: v.reduce((x, y) => x + y, 0) / v.length }));
}

const dayNum = d => Math.round(Date.parse(d + 'T12:00:00Z') / DAY);

/**
 * The weekly rate of change of body weight: the median of the slopes between every pair of
 * weigh-ins (Theil–Sen), so one odd morning (salt, a late meal, a different scale) cannot tilt it.
 * `noise` is the spread of the weigh-ins around that line, in kg; `significant` is whether the
 * change over the period is clearly bigger than that spread.
 */
export function weightTrend(points) {
  const n = points.length;
  if (n < MIN_WEIGH_INS) return null;
  const xs = points.map(p => dayNum(p.d)), ys = points.map(p => p.kg);
  const span = xs[n - 1] - xs[0];
  if (span < MIN_WEIGH_SPAN_DAYS) return null;
  const slopes = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (xs[j] > xs[i]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
  const perDay = median(slopes);
  const b = median(ys.map((y, i) => y - perDay * xs[i]));
  const resid = ys.map((y, i) => y - (b + perDay * xs[i]));
  const noise = median(resid.map(Math.abs)) * 1.4826;
  const mean = ys.reduce((x, y) => x + y, 0) / n;
  const perWeek = perDay * WEEK;
  return {
    n, span, kg: r1(ys[n - 1]), first: r1(ys[0]), mean: r1(mean),
    perWeek: r2(perWeek), pctPerWeek: r2((perWeek / mean) * 100),
    noise: r2(noise), significant: Math.abs(perWeek * (span / WEEK)) > 2 * noise + 0.2
  };
}

/* ------------------------------------------------------------ intake ---- */

const mealKcal = items => {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const it of list(items)) {
    const per = isMap(it?.per) ? it.per : null;
    const amt = fin(it?.amt);
    if (!per || !(amt > 0)) continue;
    const k = amt / 100;
    for (const key of ['kcal', 'p', 'c', 'f']) { const v = fin(per[key]); if (v >= 0) t[key] += v * k; }
  }
  return t;
};

/**
 * What was logged, per day, from the meal diary: { d, kcal, p, c, f, slots }. A day counts only
 * when it holds food. A day far below the person's usual logged day is a partly logged day, and
 * is left out of the averages instead of being read as eating little.
 */
function loggedDays(S, from, to) {
  const days = new Map();
  for (const e of Object.values(isMap(S && S.nutritionMeals) ? S.nutritionMeals : {})) {
    const d = typeof e?.d === 'string' ? e.d : '';
    if (!ISO.test(d) || d < from || d > to) continue;
    const t = mealKcal(e.items);
    if (!(t.kcal > 0)) continue;
    const row = days.get(d) || { d, kcal: 0, p: 0, c: 0, f: 0, slots: {} };
    for (const k of ['kcal', 'p', 'c', 'f']) row[k] += t[k];
    const slot = typeof e.slot === 'string' ? e.slot : 'snack';
    row.slots[slot] = (row.slots[slot] || 0) + t.kcal;
    days.set(d, row);
  }
  const all = [...days.values()].sort((a, b) => (a.d < b.d ? -1 : 1));
  const usual = median(all.map(x => x.kcal));
  const usable = all.filter(x => !(usual > 0) || x.kcal >= usual * 0.5);
  return { all, usable, partial: all.length - usable.length };
}

/* ------------------------------------------------------------ training ---- */

const isWarm = s => {
  const ph = typeof s?.phase === 'string' ? s.phase.trim().toLowerCase() : '';
  if (ph) return ph === 'warmup' || ph === 'warm-up' || ph === 'warm_up';
  return s?.warmup === true;
};
const doneWork = s => s && typeof s === 'object' && !isWarm(s)
  && (s.done === true || (isMap(s.sides) && (s.sides.L?.done === true || s.sides.R?.done === true)));

function trainingOf(S, now) {
  const today = iso(now), from = iso(now - (WINDOW_DAYS - 1) * DAY), mid = iso(now - 13 * DAY);
  let sessions = 0, setsRecent = 0, setsBefore = 0, sessionsRecent = 0;
  for (const w of list(S && S.workouts)) {
    const d = typeof w?.d === 'string' ? w.d.slice(0, 10) : '';
    if (!ISO.test(d) || d < from || d > today) continue;
    const sets = list(w.entries).reduce((n, en) => n + list(en?.sets).filter(doneWork).length, 0);
    if (!sets) continue;
    sessions++;
    if (d >= mid) { setsRecent += sets; sessionsRecent++; } else setsBefore += sets;
  }
  if (!sessions) return null;
  const perWeek = r1(sessions / (WINDOW_DAYS / WEEK));
  return {
    sessions, perWeek, load: perWeek >= 4 ? 'high' : perWeek >= 2 ? 'moderate' : 'light',
    sets14d: setsRecent, setsBefore14d: setsBefore, sessions14d: sessionsRecent,
    trendPct: setsBefore > 0 ? Math.round(((setsRecent - setsBefore) / setsBefore) * 100) : null
  };
}

/* ------------------------------------------------------------ measurements ---- */

const MEASURE = /^[A-Za-z][A-Za-z0-9_:-]{0,39}$/;
const SKIP = new Set(['d', 't', '_ts', 'id', 'note', 'bpSys', 'bpDia', 'pulse']);

/** The latest reading of each measurement and the oldest one in the last eight weeks, so a change is visible. */
function measuresOf(S, now) {
  const from = iso(now - 56 * DAY), to = iso(now);
  const series = new Map();
  for (const m of list(S && S.measurements)) {
    const d = typeof m?.d === 'string' ? m.d.slice(0, 10) : '';
    if (!ISO.test(d) || d < from || d > to) continue;
    const vals = isMap(m.v) ? m.v : m;
    for (const [k, v] of Object.entries(vals)) {
      if (SKIP.has(k) || !MEASURE.test(k)) continue;
      const n = fin(v);
      if (!(n > 0 && n < 1000)) continue;
      series.set(k, [...(series.get(k) || []), { d, v: n }]);
    }
  }
  const out = [];
  for (const [key, pts] of series) {
    pts.sort((a, b) => (a.d < b.d ? -1 : 1));
    if (pts.length < 2) continue;
    const a = pts[0], z = pts[pts.length - 1];
    if (dayNum(z.d) - dayNum(a.d) < MIN_WEIGH_SPAN_DAYS) continue;
    out.push({ key, was: r1(a.v), now: r1(z.v), change: r1(z.v - a.v), n: pts.length, days: dayNum(z.d) - dayNum(a.d) });
  }
  return out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 8);
}

/* ------------------------------------------------------------ targets and goal ---- */

function targetsOf(S) {
  const raw = isMap(S && S.nutritionProfile) ? S.nutritionProfile : {};
  const pick = (k, max) => { const v = fin(raw[k]); return v > 0 && v <= max ? Math.round(v) : null; };
  const t = { kcal: pick('kcal', 10000), p: pick('p', 1000), c: pick('c', 2000), f: pick('f', 1000) };
  const any = Object.values(t).some(Boolean);
  const goal = ['lose', 'gain', 'maintain'].includes(raw.goal) ? raw.goal : null;
  return { targets: any ? t : null, goal };
}

/** Which way the person is trying to go: the nutrition goal, else the weekly-rate goal, else the weight goal. */
function directionOf(S, nutritionGoal, kg) {
  if (nutritionGoal) return { goal: nutritionGoal, from: 'nutrition' };
  const rg = S && S.rateGoal;
  if (isMap(rg) && ['lose', 'gain', 'hold'].includes(rg.dir)) return { goal: rg.dir === 'hold' ? 'maintain' : rg.dir, from: 'rate' };
  const tw = fin(S && S.targetW);
  if (tw > 0 && kg > 0) {
    const diff = kgOf(S, tw) - kg;
    if (diff <= -1) return { goal: 'lose', from: 'weight' };
    if (diff >= 1) return { goal: 'gain', from: 'weight' };
    return { goal: 'maintain', from: 'weight' };
  }
  return { goal: null, from: null };
}

/** The weekly rate (% of body weight) the goal aims at: the person's own corridor, else a cautious default. */
function corridorOf(S, goal) {
  const rg = S && S.rateGoal;
  if (isMap(rg) && ['lose', 'gain', 'hold'].includes(rg.dir) && (rg.by === '%' || rg.by == null)) {
    const lo = Math.abs(fin(rg.lo)) || 0, hi = Math.abs(fin(rg.hi)) || 0;
    const [a, b] = lo <= hi ? [lo, hi] : [hi, lo];
    if (b > 0) {
      if (rg.dir === 'hold') return { min: -b, max: b, own: true };
      return rg.dir === 'lose' ? { min: -b, max: -a, own: true } : { min: a, max: b, own: true };
    }
  }
  const d = DEFAULT_CORRIDOR[goal];
  return d ? { min: d[0], max: d[1], own: false } : null;
}

/* ------------------------------------------------------------ the review ---- */

const round25 = v => Math.round(v / 25) * 25;

/**
 * Everything the diet check knows. `status` is 'ready' when there is enough to judge a calorie
 * target (a weight trend and what was eaten), else 'insufficient' with `missing` naming what
 * would make it possible. `advice` is the rule-based adjustment (or null when nothing should
 * change); `findings` are what was noticed, each `{ id, level, data }`, level 'info', 'watch' or
 * 'alert'; `professional` lists reasons to involve a dietitian or doctor.
 */
export function reviewOf(S, now = Date.now()) {
  const to = iso(now), from = iso(now - (WINDOW_DAYS - 1) * DAY);
  const pts = weighIns(S, from, to);
  const trend = weightTrend(pts);
  const kg = pts.length ? pts[pts.length - 1].kg : null;
  const days = loggedDays(S, from, to);
  const { targets, goal: nGoal } = targetsOf(S);
  const dir = directionOf(S, nGoal, kg);
  const training = trainingOf(S, now);
  const measures = measuresOf(S, now);
  const limitations = typeof S?.coach?.profile?.limitations === 'string' && S.coach.profile.limitations.trim() ? true : false;

  const usable = days.usable;
  const avg = k => (usable.length ? Math.round(usable.reduce((n, x) => n + x[k], 0) / usable.length) : null);
  const intake = usable.length >= MIN_LOGGED_DAYS
    ? { days: usable.length, partialDays: days.partial, windowDays: WINDOW_DAYS, kcal: avg('kcal'), p: avg('p'), c: avg('c'), f: avg('f'),
        pPerKg: kg ? r2(avg('p') / kg) : null, cPerKg: kg ? r2(avg('c') / kg) : null }
    : null;

  const missing = [];
  if (!trend) missing.push('weight');
  if (!intake) missing.push('intake');
  const review = {
    window: { from, to, days: WINDOW_DAYS },
    goal: dir.goal, goalFrom: dir.from,
    corridor: dir.goal ? corridorOf(S, dir.goal) : null,
    targets,
    weight: trend ? { ...trend } : (pts.length ? { n: pts.length, kg: r1(kg), enough: false } : null),
    measures,
    intake,
    logged: { days: days.all.length, partialDays: days.partial },
    training,
    findings: [], professional: [], missing,
    status: missing.length ? 'insufficient' : 'ready',
    advice: null
  };
  if (limitations) review.professional.push('limitations');
  if (days.partial) review.findings.push({ id: 'partial-days', level: 'info', data: { days: days.partial } });
  if (!dir.goal) review.missing.push('goal');

  // Intake very low: very likely a logging gap, and if it is not, a matter for a professional.
  if (intake && intake.kcal < KCAL_FLOOR) {
    review.findings.push({ id: 'intake-low', level: 'alert', data: { kcal: intake.kcal, days: intake.days } });
    review.professional.push('low-intake');
  }
  if (trend) {
    const pct = trend.pctPerWeek;
    if (pct <= -VERY_FAST_LOSS_PCT && trend.significant) {
      review.findings.push({ id: 'loss-very-fast', level: 'alert', data: { pct, kg: trend.perWeek } });
      review.professional.push('fast-loss');
    } else if (pct <= -FAST_LOSS_PCT && trend.significant) {
      review.findings.push({ id: 'loss-fast', level: 'watch', data: { pct, kg: trend.perWeek } });
    }
    const cor = review.corridor;
    if (cor) {
      if (pct >= cor.min && pct <= cor.max) review.findings.push({ id: 'on-track', level: 'info', data: { pct, min: cor.min, max: cor.max } });
      else if (dir.goal === 'lose' && pct > cor.max && trend.span >= 21 && trend.n >= 5) {
        review.findings.push({ id: pct > 0.1 ? 'gaining-on-loss' : 'stalled', level: 'watch', data: { pct, weeks: r1(trend.span / WEEK) } });
      } else if (dir.goal === 'gain' && pct < cor.min && trend.span >= 21 && trend.n >= 5) {
        review.findings.push({ id: pct <= -0.1 ? 'losing-on-gain' : 'stalled', level: 'watch', data: { pct, weeks: r1(trend.span / WEEK) } });
      } else if (dir.goal === 'gain' && pct > cor.max) {
        review.findings.push({ id: 'gain-fast', level: 'watch', data: { pct, max: cor.max } });
      } else if (dir.goal === 'maintain' && (pct < cor.min || pct > cor.max) && trend.significant) {
        review.findings.push({ id: 'drifting', level: 'watch', data: { pct } });
      }
    }
  }
  if (intake && targets && targets.kcal) {
    const gap = Math.round(((intake.kcal - targets.kcal) / targets.kcal) * 100);
    if (Math.abs(gap) >= 15) review.findings.push({ id: 'intake-off-target', level: 'info', data: { gapPct: gap, target: targets.kcal, logged: intake.kcal } });
  }
  if (intake && kg && intake.pPerKg < 1.2 && training && training.perWeek >= 2) {
    review.findings.push({ id: 'protein-low', level: 'watch', data: { pPerKg: intake.pPerKg, perWeek: training.perWeek } });
  }
  if (intake && kg && training && training.load === 'high' && intake.cPerKg < 3 && dir.goal !== 'lose') {
    review.findings.push({ id: 'fuel-low', level: 'watch', data: { cPerKg: intake.cPerKg, perWeek: training.perWeek } });
  } else if (intake && kg && training && training.load === 'high' && intake.cPerKg < 2.5) {
    review.findings.push({ id: 'fuel-low', level: 'watch', data: { cPerKg: intake.cPerKg, perWeek: training.perWeek } });
  }
  // How the day is spread: only said with enough days to be a habit, and only about protein and the big meal.
  if (usable.length >= 10) {
    const slotKcal = {};
    let total = 0;
    for (const day of usable) for (const [s, v] of Object.entries(day.slots)) { slotKcal[s] = (slotKcal[s] || 0) + v; total += v; }
    const [bigSlot, bigKcal] = Object.entries(slotKcal).sort((a, b) => b[1] - a[1])[0] || [];
    if (total > 0 && bigKcal / total > 0.5) review.findings.push({ id: 'one-big-meal', level: 'info', data: { slot: bigSlot, pct: Math.round((bigKcal / total) * 100) } });
  }
  // Waist or body fat moving against the scale: context for the weight, not a verdict (both are noisy).
  const waist = measures.find(m => m.key === 'waist');
  if (waist && trend && Math.abs(waist.change) >= 1) {
    review.findings.push({ id: 'waist-change', level: 'info', data: { change: waist.change, days: waist.days, weightKg: r1(trend.perWeek * (waist.days / WEEK)) } });
  }
  const fat = measures.find(m => m.key === 'bodyFat');
  if (fat) review.findings.push({ id: 'body-fat-noisy', level: 'info', data: { change: fat.change, n: fat.n, days: fat.days } });

  if (review.status === 'ready') review.advice = adviceOf(review, S);
  review.limits = limitsOf(review);
  return review;
}

/* ------------------------------------------------------------ the recommendation ---- */

/**
 * The rule-based adjustment: a new set of targets and why. Null when nothing should change (on
 * track, no goal to measure against, or the safe move is "log more first").
 * Calories move by half of what the gap in weekly rate calls for, rounded to 25, at most 10% of
 * where the target stands and at most 300 kcal; never under the floor. Protein follows body
 * weight (1.6 g/kg when there is training), fat keeps its place, carbohydrate takes the rest.
 */
export function adviceOf(review) {
  const kg = review.weight?.kg;
  const w = review.weight;
  if (!w || !(kg > 0) || !review.goal) return null;
  const targets = review.targets;
  const baseKcal = targets?.kcal || review.intake?.kcal || null;
  if (!baseKcal) return null;
  if (review.professional.includes('low-intake')) return null;   // never lower anything, never "fix" a very low number
  const c = review.corridor;
  if (!c) return null;
  const mid = (c.min + c.max) / 2;
  const rate = w.pctPerWeek;
  const inRange = rate >= c.min && rate <= c.max;
  // Off the corridor is acted on when the change is real (bigger than the scatter of the weigh-ins)
  // or when it is a settled stall (five weigh-ins over three weeks that did not move: findings 'stalled').
  const settled = review.findings.some(f => f.id === 'stalled' || f.id === 'gaining-on-loss' || f.id === 'losing-on-gain');
  let dKcal = 0;
  if (!inRange && (w.significant || settled) && w.span >= 14) {
    // % of body weight a week → kcal a day: pct/100 · kg · 7700 / 7.
    const raw = ((mid - rate) / 100) * kg * KCAL_PER_KG / WEEK;
    dKcal = round25(Math.max(-MAX_STEP_KCAL, Math.min(MAX_STEP_KCAL, raw * 0.5)));
    const cap = round25(baseKcal * MAX_STEP_PCT);
    dKcal = Math.max(-cap, Math.min(cap, dKcal));
  }
  // Stalled on a loss goal with a logged intake already well under the target: the change is in the
  // logging, not the target. Say that, and move nothing.
  const findings = review.findings.map(f => f.id);
  if (findings.includes('intake-off-target') && dKcal !== 0) {
    const f = review.findings.find(x => x.id === 'intake-off-target');
    if ((dKcal < 0 && f.data.gapPct > 0) || (dKcal > 0 && f.data.gapPct < 0)) dKcal = 0;
  }
  let kcal;
  // Losing faster than is wise is never answered with a deeper cut, whatever the corridor says.
  if (review.findings.some(f => f.id === 'loss-fast' || f.id === 'loss-very-fast') && dKcal < 0) dKcal = 0;
  kcal = Math.max(KCAL_FLOOR, baseKcal + dKcal);
  dKcal = kcal - baseKcal;

  const train = review.training;
  const pTarget = train && train.perWeek >= 2 ? 1.6 : 1.2;
  const cur = targets || {};
  const pCurrent = cur.p || review.intake?.p || null;
  let p = pCurrent;
  if (!p || p / kg < 1.2 || p / kg > 2.4) p = Math.round(pTarget * kg);
  else if (findings.includes('protein-low') && cur.p == null) p = Math.round(pTarget * kg);
  else if (findings.includes('protein-low') && cur.p && cur.p / kg < pTarget) p = Math.round(Math.min(pTarget, cur.p / kg + 0.4) * kg);
  p = Math.round(p);
  let f = cur.f || review.intake?.f || Math.round((kcal * 0.27) / 9);
  f = Math.max(Math.round(0.6 * kg), Math.min(f, Math.round((kcal * 0.4) / 9)));
  let cc = Math.round((kcal - 4 * p - 9 * f) / 4);
  if (cc < Math.round(1.5 * kg) && kcal >= KCAL_FLOOR) {
    // Not enough left for carbohydrate: give fat back some room before protein.
    f = Math.max(Math.round(0.6 * kg), Math.round((kcal - 4 * p - 4 * Math.round(1.5 * kg)) / 9));
    cc = Math.max(0, Math.round((kcal - 4 * p - 9 * f) / 4));
  }
  const next = { kcal: Math.round(kcal), p, c: cc, f };
  const from = { kcal: cur.kcal || null, p: cur.p || null, c: cur.c || null, f: cur.f || null };
  const movedKcal = dKcal !== 0;
  // Protein is only moved when it is clearly off (8 g or more from where it stands), or named when
  // there was no protein target at all and the intake is low on it.
  const movedProtein = from.p != null ? Math.abs(next.p - from.p) >= 8 : findings.includes('protein-low');
  if (!movedKcal && !movedProtein) return null;                                // nothing worth changing
  return { from, to: next, deltaKcal: next.kcal - (from.kcal || baseKcal), baseKcal, basis: targets?.kcal ? 'target' : 'logged' };
}

/* ------------------------------------------------------------ the bounds ---- */

/**
 * The envelope any suggested target must stay inside, from the same facts: calories within 15% of
 * where they stand and never under the floor; protein 1.0 to 2.5 g/kg; fat from 0.5 g/kg and at
 * most 40% of the calories; carbohydrate what is left, never negative. Null without a baseline.
 */
export function limitsOf(review) {
  const kg = review.weight?.kg;
  const base = review.targets?.kcal || review.intake?.kcal || null;
  if (!base || !(kg > 0)) return null;
  const lo = Math.max(KCAL_FLOOR, Math.round(base * (1 - ENVELOPE_PCT)));
  const hi = Math.round(base * (1 + ENVELOPE_PCT));
  return {
    baseKcal: base, kg: r1(kg),
    kcal: [lo, Math.max(lo, hi)],
    p: [Math.round(1.0 * kg), Math.round(2.5 * kg)],
    f: [Math.round(0.5 * kg), Math.round(hi * 0.4 / 9)],
    c: [0, Math.round(hi / 4)],
    maxStepKcal: Math.max(MAX_STEP_KCAL, Math.round(base * MAX_STEP_PCT))
  };
}

/* ------------------------------------------------------------ for the model ---- */

/**
 * The slice the model reads: the review's facts, a week-by-week table, and the bounds. No food
 * names, no notes, no dates of individual meals: aggregates only. Shared with the model only when
 * the person has switched "Nutrition" on under What the Coach sees.
 */
export function nutritionPayload(S, now = Date.now()) {
  const r = reviewOf(S, now);
  const weeks = [];
  const pts = weighIns(S, r.window.from, r.window.to);
  const days = loggedDays(S, r.window.from, r.window.to);
  for (let i = 3; i >= 0; i--) {
    const a = iso(now - (i * WEEK + 6) * DAY), b = iso(now - i * WEEK * DAY);
    const w = pts.filter(x => x.d >= a && x.d <= b);
    const u = days.usable.filter(x => x.d >= a && x.d <= b);
    const row = { from: a, to: b };
    if (w.length) row.weightKg = r1(w.reduce((n, x) => n + x.kg, 0) / w.length), row.weighIns = w.length;
    if (u.length) {
      row.loggedDays = u.length;
      for (const k of ['kcal', 'p', 'c', 'f']) row[k] = Math.round(u.reduce((n, x) => n + x[k], 0) / u.length);
    }
    weeks.push(row);
  }
  return { review: r, weeks };
}

/* ------------------------------------------------------------ the gate ---- */

const isStr = v => typeof v === 'string' && v.trim().length > 0;
const clamp = (v, n) => String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// Words that turn advice into a medical statement. The prompt forbids them; this is what holds.
const MEDICAL = /\b(diagnos\w*|prescri\w*|disease|disorder|syndrome|diabet\w*|anorex\w*|bulim\w*|eating disorder|hypothyroid\w*|supplement\w*)\b/i;

/**
 * Is a nutrition answer safe to show and to offer as a change of targets? Everything the model
 * says about numbers is held to the review the app computed: targets inside `limits`, a step no
 * bigger than `maxStepKcal`, macros that add up, no cut while weight is already falling too fast
 * or the logged intake is under the floor. `period`, the starting targets and the professional
 * flag come from the review, never from the model. Errors are collected for the one repair round.
 * @returns {{ ok:true, nochange:true, reading:string } | { ok:true, proposal:object } | { ok:false, errors:string[] }}
 */
export function validateNutrition(data, payload) {
  const fail = errors => ({ ok: false, errors });
  if (!data || typeof data !== 'object') return fail(['the answer was not an object']);
  const review = payload && payload.nutrition && payload.nutrition.review;
  if (!review) return { ok: true, nochange: true, reading: 'not-shared' };
  if (data.nochange === true) return { ok: true, nochange: true, reading: clamp(data.reading || data.summary || '', 600) };
  if (review.status !== 'ready') return { ok: true, nochange: true, reading: 'insufficient:' + (review.missing || []).join(',') };
  const errors = [];
  if (!isStr(data.summary)) errors.push('summary is required: one or two sentences on the situation and what you recommend');
  if (!isStr(data.why)) errors.push('why is required: the reasoning, tied to numbers in the payload');
  if (!isStr(data.impact)) errors.push('impact is required: what to expect and when to look again');
  const evidence = (Array.isArray(data.evidence) ? data.evidence : []).filter(isStr).slice(0, 6).map(x => clamp(x, 300));
  if (evidence.length < 1) errors.push('evidence must list at least one fact from the payload, with its number and period');
  const timing = (Array.isArray(data.timing) ? data.timing : []).filter(isStr).slice(0, 3).map(x => clamp(x, 300));
  for (const [k, v] of [['summary', data.summary], ['situation', data.situation], ['why', data.why], ['impact', data.impact], ['professionalNote', data.professionalNote], ...evidence.map((x, i) => ['evidence[' + i + ']', x]), ...timing.map((x, i) => ['timing[' + i + ']', x])]) {
    if (typeof v === 'string' && MEDICAL.test(v)) errors.push(`${k} makes a medical statement ("${(v.match(MEDICAL) || [''])[0]}"); describe the records only and, if it matters, send the person to a dietitian or doctor`);
  }

  let adjust = null;
  const a = data.adjust;
  if (a !== undefined && a !== null) {
    const L = review.limits;
    if (!L) errors.push('there is no baseline to adjust from; answer with nochange');
    else if (!a || typeof a !== 'object') errors.push('adjust must be an object with kcal, p, c and f');
    else {
      const ok = [];
      for (const [key, range] of [['kcal', L.kcal], ['p', L.p], ['c', L.c], ['f', L.f]]) {
        if (!isInt(a[key], 0, 100000)) { errors.push(`adjust.${key} must be a whole number`); continue; }
        if (a[key] < range[0] || a[key] > range[1]) errors.push(`adjust.${key} ${a[key]} is outside ${range[0]}-${range[1]}, the safe range for this person`);
        else ok.push(key);
      }
      if (ok.length === 4) {
        const step = a.kcal - L.baseKcal;
        if (Math.abs(step) > L.maxStepKcal) errors.push(`adjust.kcal moves ${Math.abs(step)} kcal from ${L.baseKcal}; one step is at most ${L.maxStepKcal}`);
        const energy = 4 * a.p + 4 * a.c + 9 * a.f;
        if (Math.abs(energy - a.kcal) > a.kcal * 0.08) errors.push(`the macros add up to ${energy} kcal, not ${a.kcal}: 4 kcal per gram of protein and carbohydrate, 9 per gram of fat`);
        const fast = (review.findings || []).some(f => f.id === 'loss-fast' || f.id === 'loss-very-fast');
        if (fast && step < 0) errors.push('weight is already falling faster than advised; do not lower the calories');
        if ((review.professional || []).includes('low-intake') && step < 0) errors.push('the logged intake is already under the safe floor; do not lower the calories');
        if (!errors.length) adjust = { from: { kcal: review.targets?.kcal || null, p: review.targets?.p || null, c: review.targets?.c || null, f: review.targets?.f || null }, to: { kcal: a.kcal, p: a.p, c: a.c, f: a.f } };
      }
    }
  }
  if (errors.length) return fail(errors);
  if (!adjust && !timing.length) return { ok: true, nochange: true, reading: clamp(data.summary, 600) };

  const reasons = review.professional || [];
  const professional = data.seeProfessional === true || reasons.length > 0;
  return {
    ok: true,
    proposal: {
      kind: 'nutrition',
      summary: clamp(data.summary, 500),
      situation: isStr(data.situation) ? clamp(data.situation, 700) : clamp(data.summary, 500),
      evidence, timing,
      ...(adjust ? { adjust } : {}),
      why: clamp(data.why, 900),
      impact: clamp(data.impact, 500),
      confidence: ['low', 'medium', 'high'].includes(data.confidence) ? data.confidence : 'low',
      period: { from: review.window.from, to: review.window.to },
      goal: review.goal || null,
      professional: professional ? { reasons, note: isStr(data.professionalNote) ? clamp(data.professionalNote, 300) : null } : null
    }
  };
}

/** What the pipeline answers without calling a provider: not shared, or not enough records. Null when the model should be asked. */
export function nutritionGate(payload) {
  const review = payload && payload.nutrition && payload.nutrition.review;
  if (!review) return { ok: true, nochange: true, reading: 'not-shared' };
  if (review.status !== 'ready') return { ok: true, nochange: true, reading: 'insufficient:' + (review.missing || []).join(',') };
  return null;
}
