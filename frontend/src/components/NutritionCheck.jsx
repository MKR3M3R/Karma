// The Coach's diet check, drawn: the card that waits for a decision, and the same facts read-only
// from the log. It lives inside the Coach conversation (views/CoachChat.jsx) and reuses its card
// styles; the Nutrition screen is not duplicated and nothing here edits a plan or a meal. The
// only thing an accepted check changes is the four daily targets, and only after a second,
// explicit confirmation (lib/nutrition-check.js applyNutritionTargets).
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.js'
import { appendChat } from '../lib/coach.js'
import { resolvePending } from '../lib/coach-api.js'
import { ck } from '../lib/nutrition-check-ui.js'
import { currentTargets, targetsText, targetsMoved, applyNutritionTargets, recordNutrition } from '../lib/nutrition-check.js'
import { confirmSheet } from '../sheets.jsx'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'

const GOAL = { lose: 'goalLose', gain: 'goalGain', maintain: 'goalMaintain' }
const CONF = { low: 'low', medium: 'medium', high: 'high' }
const dayCount = p => Math.max(1, Math.round((Date.parse(p.to + 'T12:00:00Z') - Date.parse(p.from + 'T12:00:00Z')) / 86400000) + 1)

/** The four targets, before and after, one row each. */
function AdjustTable({ adjust, live }) {
  const rows = [['kcal', ck('kcal')], ['p', ck('protein')], ['c', ck('carbs')], ['f', ck('fat')]]
  const was = live || adjust.from || {}
  return <div className="pcard-chg" style={{ display: 'block' }}>
    <div className="pcard-chg-t">{ck('adjust')}</div>
    {rows.map(([k, label]) => {
      const a = was[k] || null, b = adjust.to[k]
      return <div key={k} className="pcard-chg-v" style={{ justifyContent: 'space-between' }}>
        <span>{label}</span>
        <span><span className="tag">{a ? (k === 'kcal' ? a : a + ' g') : ck('notSet')}</span>
          <Icon name="chevronRight" style={{ fontSize: 'var(--fs-caption)', color: 'var(--label-3)', margin: '0 6px' }} />
          <span className={'tag' + (a !== b ? ' acc' : '')}>{k === 'kcal' ? b : b + ' g'}</span></span>
      </div>
    })}
  </div>
}

/** What the check says, without the buttons: used by the waiting card and by the log's detail. */
export function NutritionBody({ p, live }) {
  const per = p.period && p.period.from && p.period.to ? ck('period', fmtDate(p.period.from), fmtDate(p.period.to)) + ' · ' + ck('days', dayCount(p.period)) : null
  return <>
    <div className="pcard-hd" style={{ paddingTop: 0 }}>
      {!!p.goal && <p className="pcard-sum" style={{ fontSize: 'var(--fs-footnote)' }}>{ck(GOAL[p.goal])}{per ? ' · ' + per : ''}</p>}
      {!p.goal && !!per && <p className="pcard-sum" style={{ fontSize: 'var(--fs-footnote)' }}>{per}</p>}
      {!!p.summary && <p className="pcard-sum">{p.summary}</p>}
    </div>
    {!!p.situation && <div className="pcard-notes"><div><Icon name="info" /><span><b>{ck('situation')}.</b> {p.situation}</span></div></div>}
    {!!(p.evidence && p.evidence.length) && <div className="pcard-notes">
      <div style={{ fontWeight: 600 }}>{ck('data')}</div>
      {p.evidence.map((e, i) => <div key={i}><Icon name="chart" />{e}</div>)}
    </div>}
    {p.adjust ? <AdjustTable adjust={p.adjust} live={live} /> : <p className="pcard-sum" style={{ fontSize: 'var(--fs-footnote)' }}>{ck('noAdjust')}</p>}
    {!!p.why && <div className="pcard-notes"><div><Icon name="lightbulb" /><span><b>{ck('why')}.</b> {p.why}</span></div></div>}
    {!!p.impact && <div className="pcard-notes"><div><Icon name="scale" /><span><b>{ck('impact')}.</b> {p.impact}</span></div></div>}
    {!!(p.timing && p.timing.length) && <div className="pcard-notes">
      <div style={{ fontWeight: 600 }}>{ck('timing')}</div>
      {p.timing.map((x, i) => <div key={i}><Icon name="clock" />{x}</div>)}
    </div>}
    {!!p.professional && <div className="pcard-note" role="note" style={{ color: 'var(--yellow)' }}>
      <Icon name="warning" /> <b>{ck('professional')}.</b> {p.professional.note || ck('professionalDefault')}
    </div>}
    {!!p.confidence && <p className="pcard-sum" style={{ fontSize: 'var(--fs-footnote)' }}>{ck('confidence', ck(CONF[p.confidence] || 'low'))}</p>}
  </>
}

/**
 * The check waiting for a decision. Accept (asks again before it writes anything), decline, or
 * check again. A check with no adjustment has nothing to accept: it is read, and kept.
 */
export function NutritionCard({ p, S, update, toast, refresh, onAgain }) {
  const live = currentTargets(S)
  const moved = targetsMoved(S, p)
  const done = (status, chat, extra) => {
    update(s => {
      const ref = recordNutrition(s, p, status, extra)
      appendChat(s, { role: 'coach', kind: status === 'applied' ? 'applied' : 'dismissed', ref, text: chat })
    })
  }
  const accept = () => {
    if (!p.adjust || moved) return
    confirmSheet({
      title: ck('confirmTitle'),
      message: ck('confirmMsg', targetsText(live), targetsText(p.adjust.to)),
      confirmText: ck('confirmBtn'),
      onConfirm: () => {
        let res = null
        update(s => {
          // Targets only; the same transaction writes the log line, so what happened is kept.
          res = applyNutritionTargets(s, p.adjust)
          if (!res) return
          const ref = recordNutrition(s, p, 'applied', res)
          appendChat(s, { role: 'coach', kind: 'applied', ref, text: ck('appliedChat', targetsText(res.to)) })
        })
        if (!res) { toast(t('That proposal can’t be read.')); return }
        resolvePending({ accepted: ['nutrition'] }).catch(() => {})
        toast(ck('applied'))
        refresh()
      }
    })
  }
  const decline = () => {
    done('declined', ck('declinedChat'))
    resolvePending({ dismissed: true }).catch(() => {})
    refresh()
  }
  const read = () => {
    done('read', ck('readChat'))
    resolvePending({ accepted: ['nutrition'] }).catch(() => {})
    refresh()
  }
  const again = async () => {
    done('again', ck('againChat'))
    await resolvePending({ dismissed: true }).catch(() => {})
    refresh()
    onAgain()
  }
  return <div className="msg coach" style={{ maxWidth: '100%', width: '100%' }}>
    <div className="pcard">
      <div className="pcard-hd">
        <div className="pcard-eyebrow">{ck('title')}</div>
        <h2 className="pcard-h">{p.adjust ? targetsText(p.adjust.to) : ck('title')}</h2>
      </div>
      <NutritionBody p={p} live={live} />
      {moved && <div className="pcard-note" role="status">{ck('stale')}</div>}
      <div className="pcard-note">{ck('disclaimer')}</div>
      <div className="pcard-ft">
        {p.adjust
          ? <Button variant="primary" icon="check" onClick={accept} disabled={moved}>{ck('apply')}</Button>
          : <Button variant="primary" icon="check" onClick={read}>{ck('gotIt')}</Button>}
        {!!p.adjust && <Button onClick={decline}>{ck('notNow')}</Button>}
        <Button icon="reset" onClick={again}>{ck('again')}</Button>
      </div>
    </div>
  </div>
}
