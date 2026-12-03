// Karma's lockup uses the K symbol (resources/karma-symbol.svg, same four polygons) and a single
// wordmark. Brand violet #7C3AED stays fixed even when a profile chooses a different accent. The
// word remains left-to-right in RTL interfaces.

const K_VIEWBOX = '28 72 460 376'
const K_POLYS = ['110,72 218,72 153,207 48,286', '264,72 458,72 273,224 174,224', '165,268 270,268 132,448 28,448', '292,268 378,268 488,448 366,448']

/** The mark alone, `height` px high (width follows, 460:376). `color` only for a one-colour use. */
export function BrandMark({ height = 24, color = '#7c3aed', className, style }) {
  return (
    <svg className={className} viewBox={K_VIEWBOX} width={height * 460 / 376} height={height}
      fill={color} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>
      {K_POLYS.map(pts => <polygon key={pts} points={pts} />)}
    </svg>
  )
}

/**
 * The lockup at `size` px type: the mark follows the wordmark's cap height and text follows the
 * theme. The inline SVG keeps its source proportions at every display size.
 */
export default function BrandLogo({ size = 34, as: Tag = 'span', className = '', style }) {
  return (
    <Tag className={('brand-lockup ' + className).trim()} dir="ltr" style={{ fontSize: size, ...style }}>
      <svg className="brand-lockup-mark" viewBox={K_VIEWBOX} aria-hidden="true" focusable="false">
        {K_POLYS.map(pts => <polygon key={pts} points={pts} />)}
      </svg>
      <span className="brand-lockup-name">Karma</span>
    </Tag>
  )
}
