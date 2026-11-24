import {createRoot, createSignal} from 'solid-js'

/*
 * The phone layout: one page at a time (the menu, then each column), with
 * the tab bar and the music player at the bottom. The same width as the
 * stylesheet's `@media (max-width: 720px)`.
 */
export const PHONE_QUERY = '(max-width: 720px)'

export const phone = createRoot(() => {
  const q = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY) : undefined
  const [on, setOn] = createSignal(!!q?.matches)
  q?.addEventListener?.('change', (e) => setOn(e.matches))
  return on
})
