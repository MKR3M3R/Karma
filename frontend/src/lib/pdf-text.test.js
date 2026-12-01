// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { pdfText, PdfError } from './pdf-text.js'

const fx = name => new Uint8Array(readFileSync(new URL('./fixtures/nutrition-import/' + name, import.meta.url)))
const pdf = body => new TextEncoder().encode(body)

describe('pdfText', () => {
  it('reads a PDF made by a plain generator (ASCII85 + Flate, WinAnsi text), accents included', async () => {
    const lines = await pdfText(fx('plano-simples.pdf'))
    expect(lines).toContain('Plano alimentar - João')
    expect(lines).toContain('Café da manhã (07:00)')
    expect(lines).toContain('Feijão preto cozido: 4 colheres de sopa')
  })
  it('reads a LibreOffice PDF (subset fonts through ToUnicode) and keeps a table row on one line', async () => {
    const lines = await pdfText(fx('plano-libreoffice.pdf'))
    expect(lines).toContain('Plano alimentar - João')
    expect(lines.some(l => /Arroz branco cozido - 100 g/.test(l))).toBe(true)
    expect(lines.some(l => /^Alimento\s+Quantidade\s+Obs$/.test(l))).toBe(true)
    expect(lines.some(l => /^Aveia em flocos\s+30 g$/.test(l))).toBe(true)
  })
  it('says so for a file that is not a PDF', async () => {
    await expect(pdfText(pdf('hello'))).rejects.toMatchObject({ code: 'not-pdf' })
  })
  it('says "no text" for a PDF with no readable text (a scan)', async () => {
    const scan = pdf('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << >> >>\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF')
    await expect(pdfText(scan)).rejects.toMatchObject({ code: 'no-text' })
  })
  it('says "encrypted" for a protected PDF', async () => {
    const enc = pdf('%PDF-1.4\n1 0 obj\n<< /Filter /Standard /V 1 /R 2 >>\nendobj\ntrailer << /Root 2 0 R /Encrypt 1 0 R >>\n%%EOF')
    await expect(pdfText(enc)).rejects.toBeInstanceOf(PdfError)
    await expect(pdfText(enc)).rejects.toMatchObject({ code: 'encrypted' })
  })
})
