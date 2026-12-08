/*
 * Zenith's own right-click menus. Things in the app (a post, a link, a
 * column's title bar) register what their menu does; a right-click on one
 * opens it in place of the browser's. The browser's menu stays for
 * everything else: text you've selected, text boxes, empty space, media
 * without a menu of its own, and any right-click with Shift held.
 *
 * A provider is handed where the pointer was. It opens its own menu there
 * and returns true, or returns false to pass the click on outward.
 */
export type ContextProvider = (x: number, y: number) => boolean

const providers = new WeakMap<Element, ContextProvider>()

/** Register `el`'s menu. Returns the undo. */
export function provideContextMenu(el: Element, p: ContextProvider): () => void {
  providers.set(el, p)
  return () => {
    if (providers.get(el) === p) providers.delete(el)
  }
}

export function providerOf(el: Element): ContextProvider | undefined {
  return providers.get(el)
}

/* The kind of the last press, for a context menu that doesn't say (a long-press on a phone). */
let lastPointer = ''
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => (lastPointer = e.pointerType), {capture: true, passive: true})
}
/*
 * By touch: the menu says so, or the last press was a finger. A phone's
 * double-tap or press-and-drag to select text sends its menu as if from a
 * mouse, so the press itself is what counts.
 */
const byTouch = (e: MouseEvent) => (e as PointerEvent).pointerType === 'touch' || lastPointer === 'touch' || touchOnly()
/* A device with no mouse or trackpad at all (a phone): its text boxes are always the phone's own. */
const touchOnly = () => typeof matchMedia === 'function' && !matchMedia('(any-pointer: fine)').matches

/** Whether the browser's own menu should show for this right-click. */
export function leaveToBrowser(e: MouseEvent): boolean {
  if (e.shiftKey) return true
  const t = e.target as Element | null
  if (!t || !(t instanceof Element)) return true
  /* A long-press in a text box on a phone selects text: the phone's own cut, copy and paste bar, never the style menu (that's the Aa button). */
  if (byTouch(e) && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true
  /* Selected post text in the composer gets Zenith's style menu; any other text box keeps the browser's (spelling and all). */
  const ta = t.closest('textarea')
  if (ta && ta.dataset.styleMenu !== undefined && ta.selectionStart !== ta.selectionEnd) return false
  if (t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true
  const sel = window.getSelection()
  if (!ta && sel && !sel.isCollapsed && sel.toString().trim()) return true
  return false
}
