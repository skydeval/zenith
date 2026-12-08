/*
 * A post's action row stays on one line: when its counts don't fit (big
 * numbers, a narrow column), their text steps down a size at a time, the
 * places to tap staying as they are; at the last size those get a little
 * narrower too. Still too wide, Save moves into the ⋯ menu, then Share does
 * (on a phone Share is always there). Wrapping is left for a row that
 * still can't fit. Measured, so a post with small counts keeps the full
 * size whatever the column. One observer for every row: a row is fitted
 * again when it or any of its counts changes size.
 */
export type Tucked = '' | 'save' | 'save share'

const STEPS: Array<[string, Tucked]> = [
  ['0', ''],
  ['1', ''],
  ['2', ''],
  ['3', ''],
  ['3', 'save'],
  ['3', 'save share'],
]

function fits(row: HTMLElement) {
  return row.scrollWidth <= row.clientWidth + 0.5
}

const told = new WeakMap<HTMLElement, (t: Tucked) => void>()

function fit(row: HTMLElement) {
  if (!row.isConnected || !row.clientWidth) return
  let tucked: Tucked = ''
  for (const [size, tuck] of STEPS) {
    row.dataset.fit = size
    row.dataset.tuck = tuck
    tucked = tuck
    if (fits(row)) break
  }
  if (!fits(row)) row.dataset.fit = 'wrap'
  told.get(row)?.(tucked)
}

let observer: ResizeObserver | undefined
const rowOf = new WeakMap<Element, HTMLElement>()

function watcher() {
  if (!observer) {
    observer = new ResizeObserver((entries) => {
      const rows = new Set<HTMLElement>()
      for (const e of entries) {
        const row = rowOf.get(e.target)
        if (row) rows.add(row)
      }
      rows.forEach(fit)
    })
  }
  return observer
}

/** Keep this action row on one line; `onTuck` hears which buttons moved into the ⋯ menu. Returns the cleanup. */
export function fitActions(row: HTMLElement, onTuck?: (t: Tucked) => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {}
  if (onTuck) told.set(row, onTuck)
  const o = watcher()
  const parts = [row, ...row.querySelectorAll<HTMLElement>('.act-count, .act.reply')]
  for (const p of parts) {
    rowOf.set(p, row)
    o.observe(p)
  }
  fit(row)
  return () => parts.forEach((p) => o.unobserve(p))
}
