/*
 * Stripes: pictures stacked down a few columns with no gaps, each one going
 * under whichever column is shortest so far. Laid out on a CSS grid of 1px
 * rows, so the list keeps its own order for Tab and screen readers and only
 * where each one sits changes.
 *
 * `ratios` are height / width. `extra` is any fixed height a tile adds
 * (a border, say) beyond its picture. Rows count from 1, as grid lines do.
 */
export type StripeSpot = {col: number; row: number; span: number}

export function placeStripes(ratios: number[], colWidth: number, cols: number, gap: number, extra = 0): {spots: StripeSpot[]; end: number} {
  const heights = Array<number>(cols).fill(1)
  const spots = ratios.map((r) => {
    const span = Math.max(1, Math.round(colWidth * (r > 0 && Number.isFinite(r) ? r : 1) + extra + gap))
    const col = heights.indexOf(Math.min(...heights))
    const spot = {col, row: heights[col]!, span}
    heights[col]! += span
    return spot
  })
  return {spots, end: Math.max(...heights)}
}

/** A spot as grid placement for a tile's style. */
export const stripeStyle = (s: StripeSpot) => ({'grid-column': `${s.col + 1}`, 'grid-row': `${s.row} / span ${s.span}`})
