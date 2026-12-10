/*
 * A strip that scrolls sideways (a carousel) dragged with the mouse, like
 * a touch swipe. The strip gets `dragging` while it moves (snapping off);
 * a drag doesn't count as a click on what it ends over. Touch, trackpads
 * and the scrollbar scroll it as they always do.
 */
export function dragScroll(e: PointerEvent, el: HTMLElement) {
  if (e.pointerType !== 'mouse' || e.button !== 0 || el.scrollWidth <= el.clientWidth) return
  const x0 = e.clientX
  const start = el.scrollLeft
  let moved = false
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - x0
    if (!moved && Math.abs(dx) < 6) return
    if (!moved) {
      moved = true
      el.classList.add('dragging')
    }
    el.scrollLeft = start - dx
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    if (!moved) return
    el.classList.remove('dragging')
    const eat = (ev: MouseEvent) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    window.addEventListener('click', eat, {capture: true, once: true})
    setTimeout(() => window.removeEventListener('click', eat, {capture: true}), 0)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

/** A mouse wheel over a sideways strip scrolls it sideways (only while it can move, so the page scrolls at its ends). */
export function wheelScroll(e: WheelEvent, el: HTMLElement) {
  if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
  const before = el.scrollLeft
  el.scrollLeft += e.deltaY
  if (el.scrollLeft !== before) e.preventDefault()
}
