// A small CSV / TSV reader for the nutrition importers: quoted fields, doubled quotes, embedded
// commas and newlines, BOM, CRLF, and the delimiter picked from the header line (comma, semicolon
// or tab: a spreadsheet saved in a comma-decimal locale uses ';'). lib/import-csv.js has a reader
// of the same kind, but it comes with the whole exercise catalogue; Nutrition should not load that.
export function csvRows(text) {
  const s = String(text ?? '').replace(/^﻿/, '')
  const nl = s.search(/[\r\n]/)
  const head = (nl < 0 ? s : s.slice(0, nl)).replace(/"[^"]*"/g, '')
  const count = ch => head.split(ch).length - 1
  const sep = count('\t') > Math.max(count(';'), count(',')) ? '\t' : count(';') > count(',') ? ';' : ','
  const rows = []
  let row = [], field = '', quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++ } else quoted = false } else field += c
    } else if (c === '"') quoted = true
    else if (c === sep) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(x => x !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(x => x !== '')) rows.push(row)
  return rows
}
