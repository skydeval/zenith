/*
 * Keeping keyboard focus somewhere sensible (WCAG 2.4.3). When the control
 * that had focus is removed, swapped for something else, or a whole view
 * changes, the browser drops focus to the page body and keyboard and screen
 * reader users start over from the top. These put it on the next sensible
 * thing instead, once the change has rendered.
 */

type Target = Element | string | null | undefined | (() => Element | string | null | undefined)

function resolve(t: Target, root?: ParentNode): HTMLElement | null {
  const v = typeof t === 'function' ? t() : t
  if (!v) return null
  const el = typeof v === 'string' ? (root ?? document).querySelector<HTMLElement>(v) : (v as HTMLElement)
  if (!el || !el.isConnected) return null
  /* Not something that can't take focus now. */
  if ((el as HTMLButtonElement).disabled || el.closest('[inert], [hidden]')) return null
  return el
}

/** Focus the element now, making it focusable first if it isn't (a heading, a list). */
export function focusNow(el: HTMLElement, opts?: FocusOptions): void {
  if (!el.matches('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]')) el.tabIndex = -1
  /*
   * Inside an open dialog, only the dialog scrolls: the browser would also
   * scroll every container the dialog sits in, sliding the deck behind it.
   */
  const dialog = el.closest('dialog')
  if (dialog?.open && !opts?.preventScroll) {
    el.focus({...opts, preventScroll: true})
    const box = dialog.getBoundingClientRect()
    const at = el.getBoundingClientRect()
    if (at.top < box.top) dialog.scrollTop -= box.top - at.top + 8
    else if (at.bottom > box.bottom) dialog.scrollTop += at.bottom - box.bottom + 8
    return
  }
  el.focus({preventScroll: false, ...opts})
}

/**
 * After the current update has rendered, focus the first of `targets` that
 * exists and can take focus. A target is an element, a selector (searched in
 * `root`, or the document), or a function returning either. Nothing happens
 * if focus has meanwhile gone somewhere on purpose (not the body).
 */
export function focusAfter(targets: Target | Target[], root?: ParentNode): void {
  const list = Array.isArray(targets) ? targets : [targets]
  const before = document.activeElement
  const run = () => {
    const now = document.activeElement
    /* Someone else moved focus already (a dialog, the user): leave it. */
    if (now && now !== document.body && now !== before && now.isConnected) return
    for (const t of list) {
      const el = resolve(t, root)
      if (el) return focusNow(el)
    }
  }
  queueMicrotask(() => requestAnimationFrame(run))
}

/**
 * For a list where the focused row is about to be removed: the row that
 * should get focus afterwards (the next one, else the previous one), found
 * by `selector` among the list's rows. Call before removing; pass the result
 * to `focusAfter` with a fallback.
 */
export function neighbourOf(row: Element | null | undefined, selector: string): Element | null {
  if (!row) return null
  const all = [...(row.parentElement?.children ?? [])]
  const i = all.indexOf(row)
  const pick = (r: Element | undefined) => (r ? (r.matches(selector) ? r : r.querySelector(selector)) : null)
  return pick(all[i + 1]) ?? pick(all[i - 1])
}
