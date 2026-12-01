// Reading the text out of a spreadsheet (.xlsx) or a Word file (.docx), offline, with no library.
// Both are zip archives of XML. lib/zip.js reads only the store-only archives our own backups use,
// so this has its own small reader for the usual "deflate" ones, with the same kind of limits:
// a size cap on the file, on each part read, and on the number of parts, because a crafted archive
// can claim a few kilobytes and unpack to gigabytes (a zip bomb).
//
// The inflating is the platform's: DecompressionStream('deflate-raw') (every WebView the app
// ships in, Node 18+). Where it is missing the readers throw OfficeError('no-inflate') and the
// import screen says to export the file as CSV or paste its text instead.
//
//   readXlsx(bytes)  -> [{ name, rows: string[][] }]   one entry per sheet, cells as text
//   readDocx(bytes)  -> { lines: string[], tables: string[][][] }   paragraphs, and tables as rows of cells

export class OfficeError extends Error {
  constructor(code) { super(code); this.name = 'OfficeError'; this.code = code }
}

export const LIMITS = Object.freeze({ file: 25 * 1024 * 1024, part: 24 * 1024 * 1024, entries: 2000, sheets: 20, rows: 5000, cols: 60 })

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

/** The entries of a zip as { name, method, csize, usize, offset }, read from its central directory. */
export function zipIndex(bytes) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes)
  if (bytes.length > LIMITS.file) throw new OfficeError('too-large')
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break }
  }
  if (eocd < 0) throw new OfficeError('not-zip')
  const count = u16(bytes, eocd + 10)
  let p = u32(bytes, eocd + 16)
  if (count > LIMITS.entries || count === 0xffff) throw new OfficeError('too-many')
  const dec = new TextDecoder()
  const out = []
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || u32(bytes, p) !== 0x02014b50) throw new OfficeError('not-zip')
    const flags = u16(bytes, p + 8)
    const method = u16(bytes, p + 10)
    const csize = u32(bytes, p + 20), usize = u32(bytes, p + 24)
    const nameLen = u16(bytes, p + 28), extra = u16(bytes, p + 30), comment = u16(bytes, p + 32)
    const offset = u32(bytes, p + 42)
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extra + comment
    if (flags & 1) throw new OfficeError('encrypted')
    out.push({ name, method, csize, usize, offset })
  }
  return out
}

/** Inflate raw deflate data, giving up past `limit` bytes of output. */
export async function inflateRaw(data, limit = LIMITS.part) {
  if (typeof DecompressionStream !== 'function') throw new OfficeError('no-inflate')
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const chunks = []
  let total = 0
  for (;;) {
    let r
    try { r = await reader.read() } catch { throw new OfficeError('bad-data') }
    if (r.done) break
    total += r.value.length
    if (total > limit) { try { await reader.cancel() } catch { /* already closing */ } throw new OfficeError('too-large') }
    chunks.push(r.value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

/** One entry's bytes, or null when the archive has no such entry. */
export async function zipEntry(bytes, index, name) {
  const e = index.find(x => x.name === name)
  if (!e) return null
  if (e.usize > LIMITS.part) throw new OfficeError('too-large')
  if (u32(bytes, e.offset) !== 0x04034b50) throw new OfficeError('not-zip')
  const start = e.offset + 30 + u16(bytes, e.offset + 26) + u16(bytes, e.offset + 28)
  const data = bytes.subarray(start, start + e.csize)
  if (e.method === 0) return data
  if (e.method !== 8) throw new OfficeError('unsupported')
  return inflateRaw(data, Math.min(LIMITS.part, Math.max(e.usize, 1) + 1024))
}

const textOf = async (bytes, index, name) => {
  const b = await zipEntry(bytes, index, name)
  return b ? new TextDecoder('utf-8').decode(b) : null
}

/* ---------------------------------------------------------------- xml ---- */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unxml = s => String(s).replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g, (_, d, h, n) => {
  if (n) return ENT[n]
  const cp = d ? Number(d) : parseInt(h, 16)
  return cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : ''
})
// The text of every <t> run inside a fragment (spreadsheet strings and Word runs both use it).
const runs = frag => [...frag.matchAll(/<(?:w:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:w:)?t>/g)].map(m => unxml(m[1])).join('')

const colIndex = ref => {
  const m = /^([A-Z]+)/i.exec(ref || '')
  if (!m) return -1
  let n = 0
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/* --------------------------------------------------------------- xlsx ---- */

/** Every sheet of an .xlsx as { name, rows }, cells as text (a date or a number is the stored value, not its display format). */
export async function readXlsx(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const index = zipIndex(bytes)
  const wb = await textOf(bytes, index, 'xl/workbook.xml')
  if (!wb) throw new OfficeError('not-xlsx')
  const rels = await textOf(bytes, index, 'xl/_rels/workbook.xml.rels') || ''
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => {
    const id = /\bId="([^"]*)"/.exec(m[0])?.[1], to = /\bTarget="([^"]*)"/.exec(m[0])?.[1]
    return [id, to]
  }))
  const shared = []
  const ss = await textOf(bytes, index, 'xl/sharedStrings.xml')
  if (ss) for (const m of ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(runs(m[1]))
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].slice(0, LIMITS.sheets).map((m, i) => ({
    name: unxml(/\bname="([^"]*)"/.exec(m[0])?.[1] || 'Sheet ' + (i + 1)),
    to: target.get(/\br:id="([^"]*)"/.exec(m[0])?.[1]) || 'worksheets/sheet' + (i + 1) + '.xml',
  }))
  const out = []
  for (const sh of sheets) {
    const path = sh.to.startsWith('/') ? sh.to.slice(1) : 'xl/' + sh.to.replace(/^\.\//, '')
    const xml = await textOf(bytes, index, path)
    if (!xml) continue
    const rows = []
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= LIMITS.rows) break
      const row = []
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1], body = cm[2] || ''
        const col = colIndex(/\br="([^"]*)"/.exec(attrs)?.[1])
        const at = col >= 0 ? col : row.length
        if (at >= LIMITS.cols) continue
        const type = /\bt="([^"]*)"/.exec(attrs)?.[1]
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
        let val = ''
        if (type === 's') val = shared[Number(v)] ?? ''
        else if (type === 'inlineStr') val = runs(body)
        else if (v != null) val = unxml(v)
        while (row.length < at) row.push('')
        row[at] = val
      }
      rows.push(row)
    }
    out.push({ name: sh.name, rows })
  }
  if (!out.length) throw new OfficeError('not-xlsx')
  return out
}

/* --------------------------------------------------------------- docx ---- */

const paragraphText = frag => {
  let s = ''
  for (const m of frag.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>|<w:cr\s*\/>/g)) s += m[1] != null ? unxml(m[1]) : m[0].startsWith('<w:tab') ? '\t' : '\n'
  return s
}

/** A .docx's paragraphs as lines, and its tables as rows of cells. */
export async function readDocx(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const index = zipIndex(bytes)
  const xml = await textOf(bytes, index, 'word/document.xml')
  if (!xml) throw new OfficeError('not-docx')
  const lines = []
  const tables = []
  // Tables first: cut them out so their cells are not read twice as paragraphs.
  const body = xml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, tbl => {
    const rows = []
    for (const tr of tbl.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
      const cells = [...tr[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map(tc => [...tc[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(p => paragraphText(p[0])).join(' ').replace(/\s+/g, ' ').trim())
      if (cells.some(Boolean)) rows.push(cells.slice(0, LIMITS.cols))
      if (rows.length >= LIMITS.rows) break
    }
    if (rows.length) tables.push(rows)
    return '<w:p><w:r><w:t>' + '\u0000TABLE' + (tables.length - 1) + '</w:t></w:r></w:p>'
  })
  for (const p of body.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)) {
    for (const piece of paragraphText(p[0]).split('\n')) {
      const s = piece.replace(/\s+/g, ' ').trim()
      if (s && !s.startsWith('\u0000TABLE')) lines.push(s)
      if (lines.length >= LIMITS.rows) break
    }
  }
  return { lines, tables }
}
