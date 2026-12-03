// The diet check on the app's side: what to say when the Coach had nothing to propose, how an
// accepted proposal reaches the person's targets (only ever from a confirmed tap), and what the
// log keeps. The numbers themselves come from api/coach/core/nutrition-review.js, which the
// server, the phone and the tests all run; nothing here decides a target.
import { profileOf } from './nutrition.js'
import { appendLog } from './coach.js'
import { ck } from './nutrition-check-ui.js'
import { KCAL_FLOOR } from '../../../api/coach/core/nutrition-review.js'

export const KEYS = ['kcal', 'p', 'c', 'f']

/**
 * The Coach's reading when a diet check ended without a proposal. The pipeline answers with codes
 * ("not-shared", "insufficient:weight,intake") when it did not need a model; a model's own
 * sentence is shown as written.
 */
export function readingText(reading) {
  const r = String(reading || '').trim()
  if (r === 'not-shared') return ck('readNotShared')
  if (r.startsWith('insufficient:')) {
    const missing = r.slice('insufficient:'.length).split(',').filter(Boolean)
    const parts = [missing.includes('weight') && ck('missWeight'), missing.includes('intake') && ck('missIntake'), missing.includes('goal') && ck('missGoal')].filter(Boolean)
    return ck('readNotEnough', parts.join(' '))
  }
  return r
}

const nz = v => (Number.isFinite(v) && v > 0 ? Math.round(v) : null)

/** The four targets as they stand now, `null` where none is set. */
export function currentTargets(S) {
  const p = profileOf(S)
  return { kcal: nz(p.kcal), p: nz(p.p), c: nz(p.c), f: nz(p.f) }
}

/** "2000 kcal · P 150 g · C 220 g · F 60 g", leaving out what is not set. */
export function targetsText(t) {
  if (!t) return ck('notSet')
  const out = []
  if (t.kcal) out.push(`${t.kcal} ${ck('kcal')}`)
  if (t.p) out.push(`P ${t.p} g`)
  if (t.c) out.push(`C ${t.c} g`)
  if (t.f) out.push(`F ${t.f} g`)
  return out.length ? out.join(' · ') : ck('notSet')
}

/**
 * Has the person changed their targets since the check was made? The proposal remembers the
 * targets it started from; a different set now means the arithmetic no longer fits, so it cannot
 * be applied (the same rule as a plan that moved under a Coach review).
 */
export function targetsMoved(S, proposal) {
  const from = proposal?.adjust?.from
  if (!from) return false
  const now = currentTargets(S)
  return KEYS.some(k => (from[k] || null) !== (now[k] || null))
}

/** Is this a set of targets the app will write? A last gate, whatever produced it. */
export function validTargets(to) {
  if (!to || typeof to !== 'object') return false
  if (!KEYS.every(k => Number.isInteger(to[k]) && to[k] >= 0)) return false
  if (to.kcal < KCAL_FLOOR || to.kcal > 10000 || to.p > 1000 || to.c > 2000 || to.f > 1000) return false
  return Math.abs(4 * to.p + 4 * to.c + 9 * to.f - to.kcal) <= to.kcal * 0.1
}

/**
 * Writes the four targets into the nutrition profile, keeping everything else in it (goal, water,
 * diet, foods to avoid). Called only from the confirmed "Update targets" tap, inside update().
 * Meal plans and logged meals are never touched. Returns { from, to }, or null when the
 * proposal's numbers are not acceptable.
 */
export function applyNutritionTargets(s, adjust) {
  const to = adjust && adjust.to
  if (!validTargets(to)) return null
  const cur = profileOf(s)
  const from = currentTargets(s)
  s.nutritionProfile = { ...cur, kcal: to.kcal, p: to.p, c: to.c, f: to.f }
  return { from, to: { kcal: to.kcal, p: to.p, c: to.c, f: to.f } }
}

/** What the log keeps of a diet check, small and complete: the reading, its data, and what was decided. */
export function recordNutrition(s, proposal, status, applied = null) {
  return appendLog(s, {
    kind: 'nutrition', at: Date.now(), proposalId: proposal.id, status,
    summary: proposal.summary || '', situation: proposal.situation || '',
    evidence: Array.isArray(proposal.evidence) ? proposal.evidence.slice(0, 6) : [],
    timing: Array.isArray(proposal.timing) ? proposal.timing.slice(0, 3) : [],
    why: proposal.why || '', impact: proposal.impact || '', confidence: proposal.confidence || 'low',
    period: proposal.period || null, goal: proposal.goal || null,
    ...(proposal.adjust ? { adjust: proposal.adjust } : {}),
    ...(applied ? { applied } : {}),
    ...(proposal.professional ? { professional: proposal.professional } : {})
  })
}
