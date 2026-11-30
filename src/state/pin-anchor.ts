import {createEffect, onCleanup} from 'solid-js'

/*
 * A thread opened at a post keeps that post at the top while what's above
 * it comes in (its parents once the column has slid in, their pictures,
 * the lens's version): each would push it down. It stops as soon as you
 * scroll or touch the column yourself, or after a few seconds.
 */
const PIN_MS = 8000

export function usePinnedAnchor(root: () => HTMLElement | undefined, anchor: () => HTMLElement | undefined, hasAbove: () => boolean) {
  let until = 0
  const pin = () => {
    if (Date.now() > until) return
    if (hasAbove()) anchor()?.scrollIntoView({block: 'start'})
  }
  const unpin = () => (until = 0)
  createEffect(() => {
    const el = root()
    if (!el) return
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    for (const ev of events) el.addEventListener(ev, unpin, {passive: true})
    onCleanup(() => {
      for (const ev of events) el.removeEventListener(ev, unpin)
    })
  })
  return {
    /** A post was opened: bring it to the top and keep it there for now. */
    start() {
      until = Date.now() + PIN_MS
      requestAnimationFrame(pin)
    },
    /** Something above it changed: put it back at the top, if still pinned. */
    pin: () => requestAnimationFrame(pin),
    /** Keep it pinned while `el` (what's above it, or the whole thread) changes size. */
    watch(el: HTMLElement) {
      if (typeof ResizeObserver === 'undefined') return
      const ro = new ResizeObserver(() => pin())
      ro.observe(el)
      onCleanup(() => ro.disconnect())
    },
  }
}
