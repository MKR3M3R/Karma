// A picked file, read down to what an importer needs, whatever the format:
//   { kind, lines: string[], grids: string[][][], json? }
// `lines` is the file's text line by line (a PDF's or Word file's text, a text file, a sheet's rows
// as lines), `grids` its tables as rows of cells (a CSV, each sheet of a spreadsheet, each table of
// a Word file), `json` the parsed document of a .json. Shared by the meal-plan importer
// (lib/nutrition-import.js) and the shopping-list importer (lib/shopping-import.js).
// Offline, no library: lib/office-read.js (.xlsx, .docx), lib/pdf-text.js (.pdf).
import { csvRows } from './csv-rows.js'
import { readXlsx, readDocx, OfficeError } from './office-read.js'
import { pdfText, PdfError } from './pdf-text.js'

export const MAX_FILE = 25 * 1024 * 1024
export const MAX_TEXT_FILE = 2 * 1024 * 1024

export class ImportError extends Error {
  constructor(code, detail) { super(code); this.name = 'ImportError'; this.code = code; this.detail = detail }
}

const ext = name => (/\.([a-z0-9]{2,5})$/i.exec(name || '')?.[1] || '').toLowerCase()
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'heic', 'heif', 'webp', 'gif', 'bmp', 'tif', 'tiff'])

/** What a file is, by its name and its first bytes: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json' | 'text' | 'image' | 'unknown'. */
export function kindOf(name, head = new Uint8Array(0)) {
  const e = ext(name)
  const sig = String.fromCharCode(...head.subarray(0, 5))
  if (sig.startsWith('%PDF') || e === 'pdf') return 'pdf'
  if (IMAGE.has(e) || (head[0] === 0xff && head[1] === 0xd8) || sig.startsWith('\x89PNG')) return 'image'
  if (sig.startsWith('PK')) return e === 'docx' ? 'docx' : e === 'xlsx' || e === 'xlsm' ? 'xlsx' : e === 'doc' || e === 'odt' || e === 'ods' ? 'unknown' : 'xlsx-or-docx'
  if (e === 'xlsx' || e === 'xlsm') return 'xlsx'   // no zip signature: the reader says 'bad-file'
  if (e === 'docx') return 'docx'
  if (e === 'xls' || e === 'doc') return 'unknown'
  if (e === 'csv' || e === 'tsv') return 'csv'
  if (e === 'json') return 'json'
  if (e === 'txt' || e === 'md' || e === 'text' || e === '') return 'text'
  return 'unknown'
}

const decodeText = bytes => {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(bytes) : utf8   // a Windows editor's plain text
}

/** Table rows as text lines (cells joined by two spaces), for a sheet with no header to read columns from. */
export const rowLines = rows => rows.map(r => r.map(c => String(c ?? '').trim()).filter(Boolean).join('  ')).filter(Boolean)

/** Text pasted or typed, as a source. */
export const sourceFromText = text => ({ kind: 'text', lines: String(text ?? '').replace(/\r\n?/g, '\n').split('\n'), grids: [] })

/**
 * Throws ImportError with a `code` the screen words: 'too-large', 'image', 'scan' (a PDF with no
 * text), 'encrypted', 'unsupported', 'no-inflate' (no decompression in this WebView), 'bad-file'.
 */
export async function readSource(bytes, name) {
  if (bytes.length > MAX_FILE) throw new ImportError('too-large')
  let kind = kindOf(name, bytes)
  try {
    if (kind === 'image') throw new ImportError('image')
    if (kind === 'unknown') throw new ImportError('unsupported')
    if (kind === 'xlsx-or-docx') kind = 'xlsx'
    if (kind === 'pdf') return { kind: 'pdf', lines: await pdfText(bytes), grids: [] }
    if (kind === 'xlsx') {
      const sheets = await readXlsx(bytes)
      return { kind: 'xlsx', lines: sheets.flatMap(s => rowLines(s.rows)), grids: sheets.map(s => s.rows) }
    }
    if (kind === 'docx') {
      const { lines, tables } = await readDocx(bytes)
      return { kind: 'docx', lines, grids: tables }
    }
    if (bytes.length > MAX_TEXT_FILE) throw new ImportError('too-large')
    const text = decodeText(bytes).replace(/^﻿/, '')
    if (kind === 'json') {
      try { return { kind: 'json', lines: [], grids: [], json: JSON.parse(text) } } catch { throw new ImportError('bad-file') }
    }
    return { kind, lines: text.replace(/\r\n?/g, '\n').split('\n'), grids: kind === 'csv' ? [csvRows(text)] : [] }
  } catch (e) {
    if (e instanceof ImportError) throw e
    if (e instanceof PdfError) throw new ImportError(e.code === 'no-text' ? 'scan' : e.code === 'encrypted' ? 'encrypted' : e.code === 'too-large' ? 'too-large' : 'bad-file')
    if (e instanceof OfficeError) throw new ImportError(e.code === 'no-inflate' ? 'no-inflate' : e.code === 'encrypted' ? 'encrypted' : e.code === 'too-large' || e.code === 'too-many' ? 'too-large' : 'bad-file')
    throw new ImportError('bad-file')
  }
}
