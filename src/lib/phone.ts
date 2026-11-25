import {createRoot, createSignal} from 'solid-js'

/*
 * The phone layout (screens/Phone.tsx): under 800px wide, as Horizon
 * the shared phone layout. The same width as phone.css's
 * `@media (max-width: 799px)`.
 */
export const PHONE_QUERY = '(max-width: 799px)'

export const phone = createRoot(() => {
  const q = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY) : undefined
  const [on, setOn] = createSignal(!!q?.matches)
  q?.addEventListener?.('change', (e) => setOn(e.matches))
  return on
})
