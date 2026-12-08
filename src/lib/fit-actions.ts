/*
 * A post's action row stays on one line: when its counts don't fit (big
 * numbers, a narrow column), their text steps down a size at a time, the
 * places to tap staying as they are; only at the last step do those get a
 * little narrower too. Wrapping is left for a row that still can't fit.
 * Measured, so a post with small counts keeps the full size whatever the
 * column. One observer for every row: a row is fitted again when it or any
 * of its counts changes size.
 */
const MAX_LEVEL = 3

function fits(row: HTMLElement) {
  return row.scrollWidth <= row.clientWidth + 0.5
}

function fit(row: HTMLElement) {
  if (!row.isConnected || !row.clientWidth) return
  let level = 0
  row.dataset.fit = '0'
  while (!fits(row) && level < MAX_LEVEL) row.dataset.fit = String(++level)
  if (!fits(row)) row.dataset.fit = 'wrap'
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

/** Keep this action row on one line; returns the cleanup. */
export function fitActions(row: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {}
  const o = watcher()
  const parts = [row, ...row.querySelectorAll<HTMLElement>('.act-count, .act.reply')]
  for (const p of parts) {
    rowOf.set(p, row)
    o.observe(p)
  }
  fit(row)
  return () => parts.forEach((p) => o.unobserve(p))
}
