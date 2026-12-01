import { useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { getLang } from '../lib/i18n-core.js'
import { uid } from '../lib/format.js'
import { readFoodLine } from '../lib/food-lines.js'
import { matchFood } from '../lib/food-match.js'
import { plansOf } from '../lib/nutrition.js'
import { nt } from '../lib/nutrition-ui.js'
import {
  listsOf, itemsOf, withList, withShopItem, withoutList, nextOrd, groupItems, formatQty, listText, itemsFromPlans, listFromPlans, canonicalQty,
  MAX_ITEMS_PER_LIST, MAX_LISTS, MAX_PEOPLE, MAX_DAYS,
} from '../lib/shopping.js'
import {
  readShoppingBytes, shoppingDraftFromText, matchShoppingDraft, draftToItems, draftSig, mergeIntoList, ImportError,
} from '../lib/shopping-import.js'
import { MAX_FILE } from '../lib/import-source.js'
import { confirmSheet } from '../sheets.jsx'
import { Button, Stepper, TextField, TextArea, Section, Row, Check, SelectRow } from './ui.jsx'

// Shopping lists (lib/shopping.js): lists you keep and tick off, made by hand, imported from a file
// or pasted text, or generated from meal plans for a number of days and people. A list is
// independent of the plan it came from.

const ui = () => useUI.getState()
const lang = () => getLang()
const chipCls = on => 'chip nocap' + (on ? ' on' : '')
const messageFor = e => nt('err_' + (e instanceof ImportError ? e.code : 'bad-file'))

/* ------------------------------------------------------------ one list -- */

function ItemSheet({ item, onSave, onDelete, close }) {
  const [name, setName] = useState(item.name)
  const [n, setN] = useState(item.n == null ? '' : String(item.n))
  const [unit, setUnit] = useState(item.unit || '')
  const [note, setNote] = useState(item.note || '')
  const num = Number(String(n).replace(',', '.'))
  const save = () => {
    if (!name.trim()) return
    const next = { ...item, name: name.trim(), note: note.trim() }
    if (String(n).trim() !== '' && Number.isFinite(num) && num > 0) { const q = canonicalQty(num, unit); next.n = q.n; next.unit = q.unit } else { delete next.n; next.unit = unit.trim() }
    onSave(next)
    close()
  }
  return <>
    <h3>{nt('editItem')}</h3>
    <label className="small muted" style={{ display: 'block' }}>{nt('itemName')}<TextField value={name} maxLength={80} onChange={e => setName(e.target.value)} aria-label={nt('itemName')} /></label>
    <div className="row" style={{ gap: 8, marginTop: 10 }}>
      <label className="small muted" style={{ flex: 1 }}>{nt('itemAmount')}<TextField value={n} inputMode="decimal" onChange={e => setN(e.target.value)} aria-label={nt('itemAmount')} /></label>
      <label className="small muted" style={{ flex: 1 }}>{nt('itemUnit')}<TextField value={unit} maxLength={30} onChange={e => setUnit(e.target.value)} aria-label={nt('itemUnit')} /></label>
    </div>
    <label className="small muted" style={{ display: 'block', marginTop: 10 }}>{nt('itemNote')}<TextField value={note} maxLength={200} onChange={e => setNote(e.target.value)} aria-label={nt('itemNote')} /></label>
    <div className="muted small" style={{ margin: '10px 0', lineHeight: 1.4 }}>{nt('unitsNote')}</div>
    <div className="row" style={{ gap: 8 }}>
      <Button variant="primary" disabled={!name.trim()} onClick={save}>{t('Save')}</Button>
      {onDelete && <Button variant="ghost" className="dim" onClick={() => { onDelete(); close() }}>{t('Delete')}</Button>}
    </div>
  </>
}

function ListSheet({ id, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const list = listsOf(S).find(l => l.id === id)
  const items = itemsOf(S, id)
  const [add, setAdd] = useState('')
  const [name, setName] = useState(list?.name || '')
  if (!list) return <><h3>{nt('shopLists')}</h3><div className="muted small">{nt('noLists')}</div><Button variant="ghost" onClick={close}>{t('Done')}</Button></>
  const pending = items.filter(i => !i.bought), done = items.filter(i => i.bought)
  const put = (itemId, item) => update(s => { s.shoppingItems = withShopItem(s.shoppingItems, itemId, item) })
  const toggle = i => put(i.id, { ...i, bought: !i.bought })
  const addItem = () => {
    const f = readFoodLine(add)
    if (!f || !f.name || items.length >= MAX_ITEMS_PER_LIST) return
    const q = f.n != null ? canonicalQty(f.n, f.unit) : { n: null, unit: '' }
    const m = matchFood(S, f.name, lang())
    update(s => { s.shoppingItems = withShopItem(s.shoppingItems, uid(), { list: id, name: f.name, ...(q.n != null ? { n: q.n } : {}), ...(q.unit ? { unit: q.unit } : {}), ...(m.food && m.level !== 'candidates' ? { foodId: m.food.id } : {}), note: f.note, bought: false, ord: nextOrd(s, id) }) })
    setAdd('')
  }
  const rename = () => { if (name.trim() && name.trim() !== list.name) update(s => { s.shoppingLists = withList(s.shoppingLists, id, { ...s.shoppingLists[id], name: name.trim() }) }) }
  const group = () => {
    const { items: kept, merged } = groupItems(items)
    if (!merged.length) { ui().toast(nt('nothingToGroup')); return }
    update(s => {
      for (const k of kept) s.shoppingItems = withShopItem(s.shoppingItems, k.id, k)
      for (const m of merged) s.shoppingItems = withShopItem(s.shoppingItems, m, null)
    })
    ui().toast(nt('groupedN', merged.length))
  }
  const clearBought = () => {
    update(s => { for (const i of done) s.shoppingItems = withShopItem(s.shoppingItems, i.id, null) })
    ui().toast(nt('clearedN', done.length))
  }
  const copy = async () => { try { await navigator.clipboard.writeText(listText(items)); ui().toast(nt('copied')) } catch { /* no clipboard */ } }
  const remove = () => confirmSheet({ title: nt('deleteList'), message: list.name + ' · ' + nt('deleteListNote'), confirmText: t('Delete'), danger: true,
    onConfirm: () => { update(s => { Object.assign(s, withoutList(s, id)) }); close() } })
  const row = i => <div key={i.id} className="item" style={{ alignItems: 'center', gap: 10 }}>
    <Check checked={i.bought} onChange={() => toggle(i)} label={(i.bought ? '' : '') + i.name} />
    <div className="grow" {...{ role: 'button', tabIndex: 0, onClick: () => ui().openSheet(c => <ItemSheet item={i} close={c} onSave={next => put(i.id, next)} onDelete={() => put(i.id, null)} />) }}>
      <div className="tt" style={i.bought ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>{i.name}</div>
      {(formatQty(i) || i.note) && <div className="ss">{[formatQty(i), i.note].filter(Boolean).join(' · ')}</div>}
    </div>
  </div>
  return <>
    <TextField value={name} maxLength={80} onChange={e => setName(e.target.value)} onBlur={rename} aria-label={nt('renameList')} />
    <div className="muted small" role="status" style={{ margin: '8px 0' }}>{nt('listsOfN', done.length, items.length)}{list.from ? ' · ' + nt('fromPlansList', list.from.join(', ')) : ''}{list.days ? ' · ' + list.days + ' ' + nt('listDays').toLowerCase() : ''}{list.people ? ' · ' + list.people + ' ' + nt('listPeople').toLowerCase() : ''}</div>
    <div className="row" style={{ gap: 8, marginBottom: 10 }}>
      <TextField value={add} placeholder={nt('itemPlaceholder')} aria-label={nt('addItem')} onChange={e => setAdd(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addItem() }} />
      <Button variant="tinted" disabled={!add.trim()} onClick={addItem}>{nt('addItem')}</Button>
    </div>
    {items.length === 0 && <div className="muted small">{nt('noItems')}</div>}
    {pending.length > 0 && <Section title={nt('toBuy') + ' · ' + pending.length}><div className="list">{pending.map(row)}</div></Section>}
    {done.length > 0 && <Section title={nt('bought') + ' · ' + done.length}><div className="list">{done.map(row)}</div></Section>}
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
      <Button variant="tinted" size="sm" disabled={items.length < 2} onClick={group}>{nt('groupRepeated')}</Button>
      <Button variant="tinted" size="sm" disabled={!done.length} onClick={clearBought}>{nt('clearBought')}</Button>
      <Button variant="tinted" size="sm" disabled={!items.length} onClick={copy}>{nt('copyList')}</Button>
    </div>
    <div className="row" style={{ gap: 8, marginTop: 12 }}>
      <Button variant="primary" onClick={close}>{t('Done')}</Button>
      <Button variant="ghost" className="dim" onClick={remove}>{t('Delete')}</Button>
    </div>
  </>
}
export const openList = id => ui().openSheet(close => <ListSheet id={id} close={close} />)

/* ------------------------------------------------------- from plans ---- */

function FromPlansSheet({ close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const plans = plansOf(S)
  const [on, setOn] = useState(() => new Set(plans.map(p => p.id)))
  const [days, setDays] = useState(7)
  const [people, setPeople] = useState(1)
  const chosen = plans.filter(p => on.has(p.id))
  const [name, setName] = useState('')
  const preview = itemsFromPlans(chosen, { days, people })
  const create = () => {
    if (!chosen.length || listsOf(S).length >= MAX_LISTS) return
    const made = listFromPlans(S, chosen, { name: (name.trim() || chosen.map(p => p.name).join(', ')).slice(0, 80), days, people, makeId: uid })
    update(s => {
      s.shoppingLists = withList(s.shoppingLists, made.id, made.list)
      for (const it of made.items) { const { id: itemId, ...rest } = it; s.shoppingItems = withShopItem(s.shoppingItems, itemId, rest) }
    })
    ui().toast(nt('listCreated'))
    close()
    openList(made.id)
  }
  return <>
    <h3>{nt('listFromPlans')}</h3>
    {plans.length === 0 ? <div className="muted small">{nt('shoppingEmpty')}</div> : <>
      <div className="chips" style={{ flexWrap: 'wrap', margin: '8px 0' }}>
        {plans.map(p => <button key={p.id} type="button" className={chipCls(on.has(p.id))} aria-pressed={on.has(p.id)}
          onClick={() => setOn(s => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n })}>{p.name}</button>)}
      </div>
      <div className="small muted" style={{ marginBottom: 4 }}>{nt('listDays')}</div>
      <Stepper value={days} min={1} max={MAX_DAYS} step={1} decimal={false} ariaLabel={nt('listDays')} onChange={setDays} />
      <div className="small muted" style={{ margin: '10px 0 4px' }}>{nt('listPeople')}</div>
      <Stepper value={people} min={1} max={MAX_PEOPLE} step={1} decimal={false} ariaLabel={nt('listPeople')} onChange={setPeople} />
      <div className="muted small" style={{ margin: '10px 0', lineHeight: 1.4 }}>{nt('planPerPerson')} {nt('unitsNote')}</div>
      <TextField value={name} maxLength={80} placeholder={chosen.map(p => p.name).join(', ') || nt('listName')} onChange={e => setName(e.target.value)} aria-label={nt('listName')} />
      <div className="small" style={{ margin: '10px 0' }}>{nt('itemsN', preview.length)}</div>
    </>}
    <div className="row" style={{ gap: 8 }}>
      <Button variant="primary" disabled={!chosen.length || !preview.length} onClick={create}>{nt('createList')}</Button>
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </div>
  </>
}

/* ------------------------------------------------------------ import ---- */

function ImportReview({ draft0, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [draft, setDraft] = useState(draft0)
  const [target, setTarget] = useState('new')
  const [name, setName] = useState((draft0.source.file || '').replace(/\.[a-z0-9]{2,5}$/i, '') || nt('importedList'))
  const lists = listsOf(S)
  const edit = fn => setDraft(d => { const n = JSON.parse(JSON.stringify(d)); fn(n); return n })
  const items = draftToItems(draft)
  const live = draft.lines.filter(l => !l.skip).length
  const save = () => {
    const sig = draftSig(draft)
    if (target === 'new') {
      if (lists.length >= MAX_LISTS) return
      const id = uid()
      update(s => {
        s.shoppingLists = withList(s.shoppingLists, id, { name: name.trim() || nt('importedList'), sigs: [sig] })
        items.slice(0, MAX_ITEMS_PER_LIST).forEach((it, i) => { s.shoppingItems = withShopItem(s.shoppingItems, uid(), { ...it, list: id, ord: i + 1 }) })
      })
      ui().toast(nt('itemsAdded', Math.min(items.length, MAX_ITEMS_PER_LIST)))
      close(); openList(id); return
    }
    const r = mergeIntoList(S, target, items, sig)
    if (r.duplicate) { ui().toast(nt('dupImport')); return }
    update(s => {
      let ord = nextOrd(s, target)
      for (const u of r.updates) s.shoppingItems = withShopItem(s.shoppingItems, u.id, u.item)
      for (const it of r.adds.slice(0, Math.max(0, MAX_ITEMS_PER_LIST - itemsOf(s, target).length))) s.shoppingItems = withShopItem(s.shoppingItems, uid(), { ...it, list: target, ord: ord++ })
      const cur = s.shoppingLists[target]
      s.shoppingLists = withList(s.shoppingLists, target, { ...cur, sigs: [...(cur.sigs || []), sig] })
    })
    ui().toast(nt('itemsAdded', r.adds.length) + (r.updates.length ? ' · ' + nt('itemsUpdated', r.updates.length) : ''))
    close(); openList(target)
  }
  return <>
    <h3>{nt('importList')}</h3>
    <div className="muted small" style={{ marginBottom: 8 }}>{draft.source.file ? nt('importedFrom', draft.source.file) + ' · ' : ''}{nt('itemsN', items.length)}</div>
    <div className="list">{draft.lines.map((l, i) => <div key={l.id} className="item" style={{ alignItems: 'center', gap: 10 }}>
      <Check checked={!l.skip} onChange={() => edit(d => { d.lines[i].skip = !d.lines[i].skip })} label={l.name} />
      <div className="grow" role="button" tabIndex={0} onClick={() => ui().openSheet(c => <ItemSheet close={c} item={{ name: l.name, n: l.n ?? undefined, unit: l.unit || '', note: l.note }}
        onSave={v => edit(d => { Object.assign(d.lines[i], { name: v.name, n: v.n ?? null, unit: v.unit || null, note: v.note || '' }) })} />)}>
        <div className="tt" style={l.skip ? { opacity: 0.5 } : undefined}>{l.name}</div>
        <div className="ss">{[formatQty({ n: l.n, unit: l.unit }), l.checked ? nt('bought') : '', l.section, l.foodId ? '✓' : ''].filter(Boolean).join(' · ')}</div>
      </div>
    </div>)}</div>
    <div className="muted small" style={{ margin: '10px 0', lineHeight: 1.4 }}>{nt('unitsNote')}</div>
    <SelectRow title={nt('importInto')} sheetTitle={nt('importInto')} value={target} onChange={setTarget}
      options={[{ value: 'new', label: nt('intoNew') }, ...lists.map(l => ({ value: l.id, label: l.name }))]} />
    {target === 'new' && <div style={{ marginTop: 8 }}><TextField value={name} maxLength={80} onChange={e => setName(e.target.value)} aria-label={nt('listName')} /></div>}
    <div className="row" style={{ gap: 8, marginTop: 12 }}>
      <Button variant="primary" disabled={!live} onClick={save}>{nt('savePlans')}</Button>
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </div>
  </>
}

function ImportStart({ close }) {
  const S = useStore(s => s.S)
  const fileRef = useRef(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const open = draft => { close(); ui().openSheet(c => <ImportReview draft0={draft} close={c} />) }
  const onFile = async e => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setErr('')
    if (f.size > MAX_FILE) { setErr(nt('err_too-large')); return }
    setBusy(true)
    try { open(matchShoppingDraft(S, await readShoppingBytes(new Uint8Array(await f.arrayBuffer()), f.name), lang())) } catch (x) { setErr(messageFor(x)) } finally { setBusy(false) }
  }
  const onText = () => { setErr(''); try { open(matchShoppingDraft(S, shoppingDraftFromText(text), lang())) } catch (x) { setErr(messageFor(x)) } }
  return <>
    <h3>{nt('importList')}</h3>
    <div className="muted small" style={{ marginBottom: 12, lineHeight: 1.45 }}>{nt('importHint')}</div>
    <Button variant="primary" icon="note" disabled={busy} onClick={() => fileRef.current?.click()}>{nt('chooseFile')}</Button>
    <input ref={fileRef} type="file" hidden aria-label={nt('listFile')} data-testid="list-file"
      accept=".pdf,.xlsx,.docx,.csv,.tsv,.json,.txt,.md,text/plain,text/csv,application/json,application/pdf,image/*" onChange={onFile} />
    <div className="small muted" style={{ margin: '16px 0 6px' }}>{nt('pasteText')}</div>
    <TextArea value={text} rows={6} onChange={e => setText(e.target.value)} placeholder={nt('itemPlaceholder')} aria-label={nt('pasteText')} />
    <div className="row" style={{ gap: 8, marginTop: 10 }}>
      <Button variant="tinted" disabled={text.trim().length < 2} onClick={onText}>{nt('readText')}</Button>
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </div>
    {err && <div role="alert" className="small" style={{ margin: '12px 0', color: 'var(--red, #c0392b)', lineHeight: 1.4 }}>{err}</div>}
    <div className="muted small" style={{ marginTop: 14, lineHeight: 1.45 }}>{nt('photoTip')}</div>
  </>
}

function NewListSheet({ close }) {
  const update = useStore(s => s.update)
  const [name, setName] = useState('')
  const create = () => {
    if (!name.trim()) return
    const id = uid()
    update(s => { s.shoppingLists = withList(s.shoppingLists, id, { name: name.trim() }) })
    close(); openList(id)
  }
  return <>
    <h3>{nt('newList')}</h3>
    <TextField value={name} maxLength={80} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') create() }} placeholder={nt('listName')} aria-label={nt('listName')} />
    <div className="row" style={{ gap: 8, marginTop: 12 }}>
      <Button variant="primary" disabled={!name.trim()} onClick={create}>{nt('createList')}</Button>
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </div>
  </>
}

/* ----------------------------------------------------------- section ---- */

/** The "Shopping lists" block of the Plans tab: your lists, and how to make or import one. */
export function ShoppingListsSection() {
  const S = useStore(s => s.S)
  const lists = listsOf(S)
  return <Section title={nt('shopLists')}>
    {lists.length === 0 && <div className="muted small" style={{ padding: '10px 14px' }}>{nt('noLists')}</div>}
    {lists.map(l => <Row key={l.id} icon="list" title={l.name} subtitle={nt('listsOfN', l.bought, l.total)} value={l.pending ? nt('toBuy') + ' ' + l.pending : undefined}
      accessory="chevron" onClick={() => openList(l.id)} />)}
    <Row icon="plus" title={nt('newList')} onClick={() => ui().openSheet(c => <NewListSheet close={c} />)} />
    <Row icon="sparkles" title={nt('listFromPlans')} accessory="chevron" onClick={() => ui().openSheet(c => <FromPlansSheet close={c} />)} />
    <Row icon="note" title={nt('importList')} accessory="chevron" onClick={() => ui().openSheet(c => <ImportStart close={c} />)} />
  </Section>
}
