// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { readXlsx, readDocx, zipIndex, inflateRaw, OfficeError, LIMITS } from './office-read.js'

const fx = name => new Uint8Array(readFileSync(new URL('./fixtures/nutrition-import/' + name, import.meta.url)))

describe('xlsx', () => {
  it('reads every cell of a sheet as text, in place', async () => {
    const [sheet] = await readXlsx(fx('plano.xlsx'))
    expect(sheet.name).toBe('Plano')
    expect(sheet.rows[0]).toEqual(['Refeição', 'Horário', 'Alimento', 'Quantidade', 'Unidade', 'Observação'])
    expect(sheet.rows[1]).toEqual(['Café da manhã', '07:00', 'Pão integral', '2', 'fatias', ''])
    expect(sheet.rows).toHaveLength(9)
  })
  it('refuses something that is not a spreadsheet', async () => {
    await expect(readXlsx(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: 'not-zip' })
    await expect(readXlsx(fx('plano.docx'))).rejects.toMatchObject({ code: 'not-xlsx' })
  })
})

describe('docx', () => {
  it('reads paragraphs as lines and a table as rows of cells', async () => {
    const { lines, tables } = await readDocx(fx('plano.docx'))
    expect(lines).toContain('Café da manhã (07:00)')
    expect(lines).toContain('Arroz branco cozido - 100 g')
    expect(lines).not.toContain('Banana')   // table cells are not read twice as paragraphs
    expect(tables[0][0]).toEqual(['Alimento', 'Quantidade', 'Obs'])
    expect(tables[0][1].slice(0, 2)).toEqual(['Banana', '1 unidade'])
  })
})

// A zip with one entry, built by hand, to test the limits.
function zipOf(name, content) {
  const data = deflateRawSync(content)
  const nameB = Buffer.from(name)
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(content.length, 22); lh.writeUInt16LE(nameB.length, 26)
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(content.length, 24); cd.writeUInt16LE(nameB.length, 28); cd.writeUInt32LE(0, 42)
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10)
  const body = Buffer.concat([lh, nameB, data])
  eocd.writeUInt32LE(cd.length + nameB.length, 12); eocd.writeUInt32LE(body.length, 16)
  return new Uint8Array(Buffer.concat([body, cd, nameB, eocd]))
}

describe('limits', () => {
  it('refuses a part that claims to unpack past the limit (a zip bomb)', async () => {
    const bomb = zipOf('xl/workbook.xml', Buffer.alloc(LIMITS.part + 1024, 0))
    expect(zipIndex(bomb)[0].usize).toBeGreaterThan(LIMITS.part)
    await expect(readXlsx(bomb)).rejects.toMatchObject({ code: 'too-large' })
  })
  it('stops inflating at the cap even when the header lies', async () => {
    const lie = deflateRawSync(Buffer.alloc(2 * 1024 * 1024, 0))
    await expect(inflateRaw(lie, 1024 * 1024)).rejects.toMatchObject({ code: 'too-large' })
  })
  it('refuses a file over the size cap and bad data', async () => {
    expect(() => zipIndex(new Uint8Array(LIMITS.file + 1))).toThrow(OfficeError)
    await expect(inflateRaw(new Uint8Array([1, 2, 3, 4]))).rejects.toMatchObject({ code: 'bad-data' })
  })
})
