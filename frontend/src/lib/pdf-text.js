// The text of a PDF that has text in it (a diet plan exported from Word, Google Docs, a nutrition
// app or a browser), read offline with no library. It is deliberately small, not a PDF engine:
//   - cross-reference tables and object streams are skipped, objects are found by scanning, so a
//     slightly damaged file still reads;
//   - FlateDecode streams are inflated with the platform's DecompressionStream; other filters
//     (scans use image filters, there is no text to read in those) end in 'no-text';
//   - fonts decode through their ToUnicode map when they have one (subset fonts from Word, Docs and
//     LibreOffice always do), else as Windows-1252 text.
// Text is placed by its position: pieces on the same baseline become one line, in reading order,
// with a wide gap between pieces kept as two spaces so a table row still reads "Rice   100 g".
//
// What it cannot do, it says: pdfText() throws PdfError with 'encrypted', 'no-text' (a scan or
// photo, or fonts it cannot decode) or 'not-pdf', and the import screen sends the person to the
// paste-text route, which works with the phone's own text recognition (Live Text, Google Lens).
import { inflateRaw, LIMITS } from './office-read.js'

export class PdfError extends Error {
  constructor(code) { super(code); this.name = 'PdfError'; this.code = code }
}

const MAX_PAGES = 40
const MAX_TEXT = 400000
const latin1 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s }

// zlib stream (RFC 1950): drop the 2-byte header and the checksum, then inflate the deflate body.
async function inflateZlib(data) {
  if (data.length < 6) throw new PdfError('no-text')
  // The body ends before the 4-byte Adler-32, and the stream data can carry an end of line after
  // it. Stricter runtimes (Node 26) refuse bytes after the end of the deflate data and a cut body,
  // so the likely tails are tried in turn: checksum, checksum + LF, checksum + CRLF, nothing.
  let last
  for (const tail of [4, 5, 6, 0]) {
    try { return await inflateRaw(data.subarray(2, data.length - tail), LIMITS.part) }
    catch (e) { last = e }
  }
  throw last
}

/** Every `N G obj ... endobj` in the file as Map(number -> { dict, stream? (bytes) }), object streams expanded. */
async function readObjects(bytes) {
  const src = latin1(bytes)
  const objs = new Map()
  const re = /(\d+)\s+(\d+)\s+obj\b/g
  let m
  while ((m = re.exec(src))) {
    const start = re.lastIndex
    const end = src.indexOf('endobj', start)
    if (end < 0) break
    const body = src.slice(start, end)
    const sIdx = body.search(/stream\r?\n/)
    let dict = body, stream = null
    if (sIdx >= 0) {
      dict = body.slice(0, sIdx)
      const from = start + sIdx + body.slice(sIdx).match(/stream\r?\n/)[0].length
      const len = Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)?.[1])
      const stop = Number.isFinite(len) && src.startsWith('endstream', from + len) || /^\s*endstream/.test(src.slice(from + len, from + len + 12)) ? from + len : src.lastIndexOf('endstream', end)
      stream = bytes.subarray(from, stop)
    }
    objs.set(Number(m[1]), { dict, stream })
    re.lastIndex = end + 6
  }
  // Object streams (PDF 1.5): the objects inside are plain dictionaries.
  for (const [, o] of [...objs]) {
    if (!o.stream || !/\/Type\s*\/ObjStm/.test(o.dict)) continue
    const data = await decodeStream(o)
    if (!data) continue
    const text = latin1(data)
    const first = Number(/\/First\s+(\d+)/.exec(o.dict)?.[1])
    const n = Number(/\/N\s+(\d+)/.exec(o.dict)?.[1])
    const nums = text.slice(0, first).trim().split(/\s+/).map(Number)
    for (let i = 0; i < n && i * 2 + 1 < nums.length; i++) {
      const id = nums[i * 2], off = nums[i * 2 + 1]
      const next = i + 1 < n ? nums[(i + 1) * 2 + 1] : text.length - first
      if (!objs.has(id)) objs.set(id, { dict: text.slice(first + off, first + next), stream: null })
    }
  }
  return objs
}

function ascii85(bytes) {
  const src = latin1(bytes).replace(/\s+/g, '')
  const body = src.replace(/^<~/, '').split('~>')[0]
  const out = []
  let group = [], i = 0
  const flush = n => {
    let v = 0
    for (let k = 0; k < 5; k++) v = v * 85 + ((group[k] ?? 84) - 33)
    for (let k = 0; k < n; k++) out.push((v / 256 ** (3 - k)) & 255)
    group = []
  }
  for (; i < body.length; i++) {
    const c = body[i]
    if (c === 'z' && !group.length) { out.push(0, 0, 0, 0); continue }
    group.push(c.charCodeAt(0))
    if (group.length === 5) flush(4)
  }
  if (group.length > 1) flush(group.length - 1)
  return Uint8Array.from(out)
}

// Filters this reads: FlateDecode, ASCII85Decode, ASCIIHexDecode (alone or chained, as in
// [/ASCII85Decode /FlateDecode]). An image filter or LZW means a scan: nothing here to read.
async function decodeStream(o) {
  if (!o.stream) return null
  const f = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(o.dict)?.[1] || ''
  if (!f) return o.stream
  let data = o.stream
  try {
    for (const name of [...f.matchAll(/\/(\w+)/g)].map(m => m[1])) {
      if (name === 'FlateDecode' || name === 'Fl') data = await inflateZlib(data)
      else if (name === 'ASCII85Decode' || name === 'A85') data = ascii85(data)
      else if (name === 'ASCIIHexDecode' || name === 'AHx') data = Uint8Array.from((latin1(data).replace(/>.*$/s, '').replace(/\s+/g, '').match(/../g) || []).map(h => parseInt(h, 16)))
      else return null
    }
  } catch { return null }
  return data
}

const refOf = s => { const m = /(\d+)\s+\d+\s+R/.exec(s || ''); return m ? Number(m[1]) : null }
const dictValue = (dict, key) => {
  const i = dict.search(new RegExp('/' + key + '(?![A-Za-z0-9])'))
  if (i < 0) return null
  return dict.slice(i + key.length + 1).trimStart()
}

/* ------------------------------------------------------------ ToUnicode -- */

const hexToStr = h => {
  let s = ''
  for (let i = 0; i + 3 < h.length + 1; i += 4) { const cp = parseInt(h.slice(i, i + 4), 16); if (Number.isFinite(cp)) s += String.fromCharCode(cp) }
  return s
}
function parseCMap(text) {
  const map = new Map()
  let width = 1
  const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(text)
  if (cs) width = Math.max(1, cs[1].length / 2)
  for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(m[1], 16), hexToStr(m[2].padEnd(4, '0')))
  }
  for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]+>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1], 16), hi = Math.min(parseInt(m[2], 16), lo + 0xffff)
      if (m[3].startsWith('[')) {
        const arr = [...m[3].matchAll(/<([0-9a-fA-F]+)>/g)].map(x => hexToStr(x[1]))
        arr.forEach((v, i) => map.set(lo + i, v))
      } else {
        const base = m[3].slice(1, -1)
        const start = parseInt(base.slice(-4), 16)
        const pre = hexToStr(base.slice(0, -4))
        for (let c = lo; c <= hi; c++) map.set(c, pre + String.fromCharCode(start + (c - lo)))
      }
    }
  }
  return { map, width }
}

const CP1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '\u2014', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' }

/* ------------------------------------------------------------- content --- */

function tokenize(src) {
  const out = []
  let i = 0
  const n = src.length
  while (i < n) {
    const c = src[i]
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0') { i++; continue }
    if (c === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; continue }
    if (c === '(') {
      let depth = 1, s = ''
      i++
      while (i < n && depth) {
        const ch = src[i]
        if (ch === '\\') {
          const nx = src[i + 1]
          if (/[0-7]/.test(nx)) { const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1, i + 4))[0]; s += String.fromCharCode(parseInt(oct, 8) & 255); i += 1 + oct.length; continue }
          const esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }
          if (nx === '\n') { i += 2; continue }
          if (nx === '\r') { i += src[i + 2] === '\n' ? 3 : 2; continue }
          s += esc[nx] ?? nx; i += 2; continue
        }
        if (ch === '(') depth++
        else if (ch === ')') { depth--; if (!depth) { i++; break } }
        s += ch; i++
      }
      out.push({ t: 'str', v: s }); continue
    }
    if (c === '<' && src[i + 1] !== '<') {
      const e = src.indexOf('>', i)
      const hex = src.slice(i + 1, e < 0 ? n : e).replace(/\s+/g, '')
      let s = ''
      for (let k = 0; k < hex.length; k += 2) s += String.fromCharCode(parseInt((hex.slice(k, k + 2) + '0').slice(0, 2), 16))
      out.push({ t: 'str', v: s }); i = e < 0 ? n : e + 1; continue
    }
    if (c === '[' || c === ']') { out.push({ t: c }); i++; continue }
    if (c === '<' || c === '>') { i += src[i + 1] === c ? 2 : 1; continue }
    let j = i
    while (j < n && !/[\s()<>[\]/%]/.test(src[j])) j++
    if (c === '/') { j = i + 1; while (j < n && !/[\s()<>[\]/%]/.test(src[j])) j++; out.push({ t: 'name', v: src.slice(i + 1, j) }); i = j; continue }
    if (j === i) { i++; continue }
    const w = src.slice(i, j)
    out.push(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w) ? { t: 'num', v: Number(w) } : { t: 'op', v: w })
    i = j
  }
  return out
}

function decodeWith(font, s) {
  if (font?.cmap) {
    const { map, width } = font.cmap
    let out = ''
    for (let i = 0; i < s.length; i += width) {
      let code = 0
      for (let k = 0; k < width; k++) code = (code << 8) | (s.charCodeAt(i + k) & 255)
      out += map.get(code) ?? ''
    }
    return out
  }
  if (font?.wide) return ''   // two-byte font with no map: nothing readable
  let out = ''
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i) & 255; out += CP1252[c] ?? String.fromCharCode(c) }
  return out
}

/** The pieces { x, y, size, text } one content stream draws. */
function showText(tokens, fonts) {
  const pieces = []
  let font = null, size = 10, leading = 0
  let tm = [1, 0, 0, 1, 0, 0], lm = [1, 0, 0, 1, 0, 0]
  const stack = []
  const nl = (tx, ty) => { lm = [lm[0], lm[1], lm[2], lm[3], lm[4] + tx * lm[0] + ty * lm[2], lm[5] + tx * lm[1] + ty * lm[3]]; tm = [...lm] }
  const put = s => {
    const text = decodeWith(font, s)
    if (!text) return
    const eff = Math.abs(size * (tm[3] || 1)) || size
    pieces.push({ x: tm[4], y: tm[5], size: eff, text })
    tm = [tm[0], tm[1], tm[2], tm[3], tm[4] + text.length * eff * 0.5 * (tm[0] || 1), tm[5]]
  }
  for (const t of tokens) {
    if (t.t === 'op') {
      const a = stack.splice(0)
      const num = i => (a[i]?.t === 'num' ? a[i].v : 0)
      switch (t.v) {
        case 'BT': tm = [1, 0, 0, 1, 0, 0]; lm = [1, 0, 0, 1, 0, 0]; break
        case 'Tf': font = fonts[a[0]?.v] || null; size = num(1) || size; break
        case 'TL': leading = num(0); break
        case 'Td': nl(num(0), num(1)); break
        case 'TD': leading = -num(1); nl(num(0), num(1)); break
        case 'T*': nl(0, -leading); break
        case 'Tm': tm = [num(0), num(1), num(2), num(3), num(4), num(5)]; lm = [...tm]; break
        case 'Tj': if (a[0]?.t === 'str') put(a[0].v); break
        case "'": nl(0, -leading); if (a[0]?.t === 'str') put(a[0].v); break
        case '"': nl(0, -leading); if (a[2]?.t === 'str') put(a[2].v); break
        case 'TJ': {
          let gap = false
          for (const x of a) {
            if (x.t === 'num') { if (x.v < -230) gap = true; else if (gap === false && x.v < -120) gap = true }
            else if (x.t === 'str') { if (gap) { tm = [tm[0], tm[1], tm[2], tm[3], tm[4] + size * 0.3, tm[5]]; gap = false } put(x.v) }
          }
          break
        }
        default: break
      }
    } else stack.push(t)
  }
  return pieces
}

function linesOf(pieces) {
  const rows = []
  for (const p of pieces) {
    const row = rows.find(r => Math.abs(r.y - p.y) <= Math.max(1.5, p.size * 0.3))
    if (row) row.items.push(p)
    else rows.push({ y: p.y, items: [p] })
  }
  rows.sort((a, b) => b.y - a.y)
  return rows.map(r => {
    r.items.sort((a, b) => a.x - b.x)
    let s = ''
    let end = null
    for (const p of r.items) {
      if (end != null) {
        const gap = p.x - end
        if (gap > p.size * 2.2) s += '  '
        else if (gap > p.size * 0.12 && !/\s$/.test(s) && !/^\s/.test(p.text)) s += ' '
      }
      s += p.text
      end = p.x + p.text.length * p.size * 0.5
    }
    return s.replace(/[ \t]+$/g, '').trimStart()
  }).filter(Boolean)
}

/** The text of a PDF as lines (pages in order, a blank line between pages). Throws PdfError. */
export async function pdfText(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length > LIMITS.file) throw new PdfError('too-large')
  if (latin1(bytes.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new PdfError('not-pdf')
  const objs = await readObjects(bytes)
  if ([...objs.values()].some(o => /\/Encrypt\b/.test(o.dict) && /\/Filter\s*\/Standard/.test(o.dict)) || /\/Encrypt\s+\d+\s+\d+\s+R/.test(latin1(bytes.subarray(Math.max(0, bytes.length - 2048))))) throw new PdfError('encrypted')

  const fontCache = new Map()
  const fontOf = async id => {
    if (fontCache.has(id)) return fontCache.get(id)
    const o = objs.get(id)
    const f = { cmap: null, wide: false }
    if (o) {
      f.wide = /\/Subtype\s*\/Type0/.test(o.dict)
      const tu = refOf(dictValue(o.dict, 'ToUnicode'))
      const tuObj = tu != null ? objs.get(tu) : null
      const data = tuObj ? await decodeStream(tuObj) : null
      if (data) f.cmap = parseCMap(latin1(data))
    }
    fontCache.set(id, f)
    return f
  }
  const fontsIn = async resText => {
    const out = {}
    if (!resText) return out
    let fd = dictValue(resText, 'Font') || ''
    const r = refOf(fd.slice(0, 20))
    if (r != null && /^\d+\s+\d+\s+R/.test(fd)) fd = objs.get(r)?.dict || ''
    for (const m of fd.matchAll(/\/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R/g)) out[m[1]] = await fontOf(Number(m[2]))
    return out
  }

  // Pages in tree order; Resources inherit from the parent.
  const pages = []
  const walk = async (id, inherited, depth = 0) => {
    const o = objs.get(id)
    if (!o || depth > 20 || pages.length >= MAX_PAGES) return
    let res = dictValue(o.dict, 'Resources')
    const rr = res && /^\d+\s+\d+\s+R/.test(res) ? refOf(res) : null
    res = rr != null ? objs.get(rr)?.dict : (res ? res.slice(0, 4000) : inherited)
    if (/\/Type\s*\/Pages\b/.test(o.dict) || /\/Kids\b/.test(o.dict)) {
      const kids = dictValue(o.dict, 'Kids') || ''
      for (const m of kids.slice(0, kids.indexOf(']') + 1).matchAll(/(\d+)\s+\d+\s+R/g)) await walk(Number(m[1]), res, depth + 1)
    } else if (/\/Type\s*\/Page\b/.test(o.dict)) pages.push({ o, res })
  }
  const root = [...objs.entries()].find(([, o]) => /\/Type\s*\/Catalog\b/.test(o.dict))
  const pagesRef = root ? refOf(dictValue(root[1].dict, 'Pages')) : null
  if (pagesRef != null) await walk(pagesRef, null)
  if (!pages.length) for (const [, o] of objs) if (/\/Type\s*\/Page\b/.test(o.dict) && !/\/Type\s*\/Pages\b/.test(o.dict)) pages.push({ o, res: dictValue(o.dict, 'Resources') })

  const out = []
  let size = 0
  for (const { o, res } of pages) {
    const fonts = await fontsIn(res)
    const cont = dictValue(o.dict, 'Contents') || ''
    const ids = cont.startsWith('[') ? [...cont.slice(0, cont.indexOf(']')).matchAll(/(\d+)\s+\d+\s+R/g)].map(m => Number(m[1])) : [refOf(cont)].filter(x => x != null)
    const pieces = []
    for (const id of ids) {
      const data = await decodeStream(objs.get(id) || {})
      if (data) pieces.push(...showText(tokenize(latin1(data)), fonts))
    }
    const lines = linesOf(pieces)
    size += lines.reduce((n, l) => n + l.length, 0)
    if (size > MAX_TEXT) break
    if (lines.length) { if (out.length) out.push(''); out.push(...lines) }
  }
  if (!out.length) throw new PdfError('no-text')
  return out
}
