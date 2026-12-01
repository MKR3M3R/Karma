import { describe, expect, it } from 'vitest'
import { BRAND, drawBrand, brandNeedsBadge, cardPalette, parseColor } from './card-draw.js'
import { sharePalette, customPalette, pickedColor } from './share-card.js'

// A canvas that records the colour each rect and each text is painted with.
function ctxRecorder() {
  const log = []
  const ctx = {
    log, fillStyle: '', font: '', textAlign: '', direction: '', letterSpacing: '0px',
    measureText: t => ({ width: String(t).length * 20 }),
    fillText(t) { log.push({ kind: 'text', t: String(t), color: this.fillStyle }) },
    fillRect() { log.push({ kind: 'rect', color: this.fillStyle }) },
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {},
  }
  return ctx
}

const lum = c => {
  const [r, g, b] = parseColor(c).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe('the Karma lockup on a card', () => {
  it('is a violet mark and one "Karma" wordmark, no green and no openGym', () => {
    for (const style of ['dark', 'light']) {
      const ctx = ctxRecorder()
      drawBrand(ctx, { x: 0, y: 100, width: 800, colors: cardPalette(style), family: 'sans-serif' })
      const rects = ctx.log.filter(l => l.kind === 'rect')
      expect(rects).toHaveLength(5)
      expect(new Set(rects.map(r => r.color))).toEqual(new Set([BRAND.violet]))
      const words = ctx.log.filter(l => l.kind === 'text').map(l => l.t)
      expect(words).toContain('Karma')
      expect(words).not.toContain('open')
      expect(words).not.toContain('Gym')
    }
  })
  it('the wordmark keeps its contrast on both papers', () => {
    expect(ratio(BRAND.light, cardPalette('dark').bg)).toBeGreaterThanOrEqual(7)
    expect(ratio(BRAND.dark, cardPalette('light').bg)).toBeGreaterThanOrEqual(7)
    // the violet mark itself: graphics need 3:1, and the badge covers where it does not have it
    expect(ratio(BRAND.violet, '#000000')).toBeGreaterThanOrEqual(3)
    expect(ratio(BRAND.violet, BRAND.ink)).toBeGreaterThanOrEqual(3)
  })
  it('sits on its badge when the paper is violet, not on white or black', () => {
    expect(brandNeedsBadge('#bf5af2')).toBe(true)
    expect(brandNeedsBadge('#ffffff')).toBe(false)
    expect(brandNeedsBadge('#000000')).toBe(false)
  })
})

describe('share card palettes without an accent', () => {
  it('fall back to Karma violet, and the "Purple" swatch picks it', () => {
    expect(sharePalette('classic', 'dark').acc).toBe('#bf5af2')
    expect(customPalette(sharePalette('classic', 'dark'), { template: 'classic' }).acc).toBe('#bf5af2')
    expect(sharePalette('classic', 'dark', 'nonsense').acc).toBe('#bf5af2')
    expect(pickedColor('brand', { brand: BRAND.violet }, '#000000')).toBe('#bf5af2')
  })
})
