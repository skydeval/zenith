import {createRoot, createSignal} from 'solid-js'

/*
 * Opening "Like as…", "Repost as…" or "Follow as…": the
 * list of this account's system accounts, each acting as itself. One list
 * for the whole app; its code loads when first opened.
 */
export type ActAsRequest = {kind: 'like' | 'repost'; post: {uri: string; cid: string}} | {kind: 'follow'; profile: {did: string; handle: string}}

const state = createRoot(() => {
  const [request, setRequest] = createSignal<ActAsRequest>()
  return {request, setRequest}
})
export const actAsRequest = state.request
export const closeActAs = () => state.setRequest(undefined)
/* What had focus, for when the list closes. */
let opener: Element | null = null
export function openActAs(r: ActAsRequest) {
  opener = document.activeElement
  state.setRequest(r)
}
export function actAsOpener(): HTMLElement | null {
  return opener instanceof HTMLElement && opener.isConnected ? opener : null
}
