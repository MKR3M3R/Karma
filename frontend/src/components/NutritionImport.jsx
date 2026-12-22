import { useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { getLang } from '../lib/i18n-core.js'
import { uid } from '../lib/format.js'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { withPlan, foodById, SLOTS } from '../lib/nutrition.js'
import { nt } from '../lib/nutrition-ui.js'
import {
  readMealPlanBytes, draftFromText, matchDraft, draftToPlans, checkDuplicates, draftSummary, lineEntry, ImportError, MAX_FILE,
} from '../lib/nutrition-import.js'
import { foodName } from '../lib/nutrition-foods.js'
import Icon from './Icon.jsx'
import { Button, Segmented, TextField, TextArea, Section, Row } from './ui.jsx'

// Import a meal plan (lib/nutrition-import.js reads the file; this is the screen around it): pick a
// file or paste text, REVIEW and edit what was read, then save as ordinary plans. Nothing is saved
// before the review, a plan already saved is recognised, and what could not be counted stays as
// written (see the "kept as written" lines).

const ui = () => useUI.getState()
const lang = () => getLang()
const clone = d => JSON.parse(JSON.stringify(d))
const unitLabel = u => (u === 'ml' ? nt('ml') : u === 'g' ? 'g' : u || '')

/** "100 g", "2 fatia", "4 colher de sopa" or '' as read from a line. */
export const lineQty = l => (l.n == null ? '' : l.n + (l.unit ? ' ' + unitLabel(l.unit) : ''))

const messageFor = e => nt('err_' + (e instanceof ImportError ? e.code : 'bad-file'))

/** The sheet that starts an import. `pickFood` is the Nutrition screen's food picker (opens a sheet and calls back with an item). */
export function openMealPlanImport({ pickFood }) {
  ui().openSheet(close => <ImportStart pickFood={pickFood} close={close} />)
}

function ImportStart({ pickFood, close }) {
  const S = useStore(s => s.S)
  const fileRef = useRef(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const open = draft => { close(); ui().openSheet(c => <Review draft0={draft} pickFood={pickFood} close={c} />) }
  const onFile = async e => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setErr('')
    if (f.size > MAX_FILE) { setErr(nt('err_too-large')); return }
    setBusy(true)
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      open(matchDraft(S, await readMealPlanBytes(bytes, f.name), lang()))
    } catch (x) { setErr(messageFor(x)) } finally { setBusy(false) }
  }
  const onText = () => {
    setErr('')
    try { open(matchDraft(S, draftFromText(text, { kind: 'text', fallbackName: nt('importPlan') }), lang())) } catch (x) { setErr(messageFor(x)) }
  }
  return <>
    <h3>{nt('importPlan')}</h3>
    <div className="muted small" style={{ marginBottom: 12, lineHeight: 1.45 }}>{nt('importHint')}</div>
    <Button variant="primary" icon="note" disabled={busy} onClick={() => fileRef.current?.click()}>{nt('chooseFile')}</Button>
    <input ref={fileRef} type="file" hidden aria-label={nt('chooseFile')} data-testid="plan-file"
      accept=".pdf,.xlsx,.docx,.csv,.tsv,.json,.txt,.md,text/plain,text/csv,application/json,application/pdf,image/*" onChange={onFile} />
    <div className="small muted" style={{ margin: '16px 0 6px' }}>{nt('pasteText')}</div>
    <TextArea value={text} rows={6} onChange={e => setText(e.target.value)} placeholder={nt('pastePlaceholder')} aria-label={nt('pasteText')} />
    <div className="row" style={{ gap: 8, marginTop: 10 }}>
      <Button variant="tinted" disabled={text.trim().length < 3} onClick={onText}>{nt('readText')}</Button>
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </div>
    {err && <div role="alert" className="small" style={{ margin: '12px 0', color: 'var(--red, #c0392b)', lineHeight: 1.4 }}>{err}</div>}
    <div className="muted small" style={{ marginTop: 14, lineHeight: 1.45 }}>{nt('photoTip')}</div>
  </>
}

/* ------------------------------------------------------------ review ---- */

function LineSheet({ line, onSave, onDrop, pickFood, close }) {
  const S = useStore(s => s.S)
  const [name, setName] = useState(line.name)
  const [n, setN] = useState(line.n == null ? '' : String(line.n))
  const [unit, setUnit] = useState(line.kind === 'g' || line.kind === 'ml' ? line.kind : 'written')
  const [foodId, setFoodId] = useState(line.foodId || '')
  const [item, setItem] = useState(line.item || null)
  const food = foodId ? foodById(S, foodId) : null
  const num = Number(String(n).replace(',', '.'))
  const okNum = String(n).trim() !== '' && Number.isFinite(num) && num > 0
  const save = () => {
    const next = { ...line, name: name.trim() || line.name, foodId: foodId || undefined, item: item || undefined }
    if (okNum && (unit === 'g' || unit === 'ml')) Object.assign(next, { n: num, unit, kind: unit, amt: num })
    else { delete next.amt; if (okNum) next.n = num; else if (String(n).trim() === '') { next.n = null }; if (unit === 'written' && (line.kind === 'g' || line.kind === 'ml') && line.unit !== 'g' && line.unit !== 'ml') next.kind = line.kind }
    if (foodId || item) next.match = { ...line.match, level: 'user' }
    onSave(next)
    close()
  }
  const choose = () => pickFood(picked => {
    if (picked.foodId && foodById(S, picked.foodId)) { setFoodId(picked.foodId); setItem(null) } else { setItem(picked); setFoodId('') }
    // The picker already asked for an amount in grams or millilitres: that is what the person meant.
    setN(String(picked.amt)); setUnit(picked.base)
  })
  return <>
    <h3>{nt('lineEdit')}</h3>
    {line.raw && <div className="muted small" style={{ marginBottom: 10 }}>{nt('lineOriginal')}: “{line.raw}”</div>}
    <label className="small muted" style={{ display: 'block' }}>{nt('lineName')}<TextField value={name} maxLength={80} onChange={e => setName(e.target.value)} aria-label={nt('lineName')} /></label>
    <label className="small muted" style={{ display: 'block', marginTop: 10 }}>{nt('lineAmount')}<TextField value={n} inputMode="decimal" onChange={e => setN(e.target.value)} aria-label={nt('lineAmount')} /></label>
    <div style={{ margin: '8px 0' }}>
      <Segmented value={unit} onChange={setUnit} options={[
        { value: 'g', label: nt('lineUnitG') }, { value: 'ml', label: nt('lineUnitMl') },
        { value: 'written', label: nt('lineUnitAsWritten') + (line.unit && line.kind !== 'g' && line.kind !== 'ml' ? ' · ' + line.unit : '') },
      ]} />
    </div>
    <div className="small muted" style={{ margin: '12px 0 4px' }}>{nt('lineFood')}</div>
    <div className="small" style={{ marginBottom: 6 }}><b>{item ? item.name : food ? foodName(food, lang()) : nt('lineNoFood')}</b></div>
    <div className="chips" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
      {line.match.candidates.map(id => foodById(S, id)).filter(Boolean).filter(f => f.id !== foodId).map(f =>
        <button key={f.id} type="button" className="chip nocap" onClick={() => { setFoodId(f.id); setItem(null) }}>{nt('useSuggestion', foodName(f, lang()))}</button>)}
    </div>
    <Button variant="tinted" size="sm" onClick={choose}>{nt('chooseFood')}</Button>
    <div className="row" style={{ gap: 8, marginTop: 16 }}>
      <Button variant="primary" onClick={save}>{t('Save')}</Button>
      <Button variant="ghost" className="dim" onClick={() => { onDrop(); close() }}>{line.skip ? nt('putBack') : nt('leaveOut')}</Button>
    </div>
  </>
}

function Review({ draft0, pickFood, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [draft, setDraft] = useState(() => draft0)
  const [again, setAgain] = useState({})
  const edit = fn => setDraft(d => { const n = clone(d); fn(n); return n })
  const built = draftToPlans(S, draft, { lang: lang() })
  const checks = checkDuplicates(S, built.plans)
  const sum = draftSummary(S, draft, lang())
  const toSave = checks.filter((c, i) => c.status !== 'same' || again[built.indexes[i]])
  const save = () => {
    if (!toSave.length) { ui().toast(nt('nothingToSave')); return }
    update(s => { for (const c of toSave) s.nutritionPlans = withPlan(s.nutritionPlans, uid(), { ...c.plan, name: c.name }) })
    ui().toast(nt('plansSaved', toSave.length))
    close()
  }
  const statusOf = l => {
    if (l.skip) return nt('lineLeftOut')
    if (lineEntry(S, l, lang()).item) return nt('stCounted')
    return nt('stKept')
  }
  const needsCheck = l => !l.skip && (l.uncertain.length > 0 || (l.match.level === 'candidates' && !l.foodId))
  return <>
    <h3>{nt('reviewTitle')}</h3>
    <div className="muted small" style={{ marginBottom: 6 }}>{draft.source.file ? nt('importedFrom', draft.source.file) + ' · ' : ''}{nt('reviewSummary', sum.meals, sum.lines, sum.counted, sum.kept)}{sum.uncertain ? ' · ' + nt('reviewCheck', sum.uncertain) : ''}</div>
    <div className="muted small" style={{ marginBottom: 12, lineHeight: 1.45 }}>{nt('keptHint')}</div>
    {draft.repeated > 0 && <div className="muted small" style={{ marginBottom: 8 }}>{nt('repeatedDropped', draft.repeated)}</div>}
    {built.trimmed > 0 && <div className="small" role="status" style={{ marginBottom: 8 }}>{nt('trimmedNote', built.trimmed)}</div>}
    {draft.plans.map((plan, pi) => {
      const at = built.indexes.indexOf(pi)
      const chk = at >= 0 ? checks[at] : null
      return <div key={pi} style={{ marginBottom: 18 }}>
        <TextField value={plan.name} maxLength={80} onChange={e => edit(d => { d.plans[pi].name = e.target.value })} aria-label={nt('planName')} />
        {chk && chk.status === 'same' && <div className="small" role="status" style={{ margin: '6px 0' }}>{nt('dupSame')}
          <Button variant="ghost" size="sm" onClick={() => setAgain(a => ({ ...a, [pi]: !a[pi] }))}>{again[pi] ? t('Cancel') : nt('saveAgain')}</Button></div>}
        {chk && chk.status === 'name' && <div className="small muted" role="status" style={{ margin: '6px 0' }}>{nt('dupName', chk.name)}</div>}
        {plan.meals.map((meal, mi) => <Section key={mi} title={(meal.unassigned ? nt('unassignedMeal') : meal.label || nt('slot_' + meal.slot)) + (meal.time ? ' · ' + meal.time : '')}>
          <div className="row" style={{ gap: 8, padding: '8px 14px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 150px' }}><Segmented value={meal.slot} onChange={v => edit(d => { d.plans[pi].meals[mi].slot = v; d.plans[pi].meals[mi].unassigned = false })}
              options={SLOTS.map(s => ({ value: s, label: nt('slot_' + s).slice(0, 9) }))} /></div>
            <div style={{ flex: '0 1 110px' }}><TextField value={meal.time} placeholder="HH:MM" inputMode="numeric" maxLength={5} aria-label={nt('mealTime')}
              onChange={e => edit(d => { d.plans[pi].meals[mi].time = e.target.value })} /></div>
          </div>
          {meal.lines.map((l, li) => <Row key={l.id} title={l.name} className={l.skip ? 'dim' : ''}
            subtitle={[lineQty(l), l.foodId ? foodName(foodById(S, l.foodId) || { name: '' }, lang()) : l.item ? l.item.name : '', statusOf(l), needsCheck(l) ? nt('stCheck') : ''].filter(Boolean).join(' · ')}
            accessory="chevron" onClick={() => ui().openSheet(c => <LineSheet line={l} pickFood={pickFood} close={c}
              onSave={next => edit(d => { d.plans[pi].meals[mi].lines[li] = next })} onDrop={() => edit(d => { d.plans[pi].meals[mi].lines[li].skip = !l.skip })} />)} />)}
        </Section>)}
      </div>
    })}
    <div className="row" style={{ gap: 8 }}>
      <Button variant="primary" disabled={!toSave.length} onClick={save}>{nt('savePlans')}{toSave.length ? ' (' + toSave.length + ')' : ''}</Button>
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </div>
  </>
}
