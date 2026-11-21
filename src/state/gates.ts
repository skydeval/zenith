import {createStore} from 'solid-js/store'

/*
 * What the thread's gates say right now, for the post menu and the cards:
 * replies the thread's author hid for everyone (seeded from the thread's
 * `hiddenByThreadgate` items) and quotes of your posts you detached. Both
 * change the moment you act, before the write lands (no felt lag), and go
 * back if it fails.
 */
const [state, setState] = createStore<{hidden: Record<string, boolean>; detached: Record<string, boolean | undefined>}>({hidden: {}, detached: {}})

export function isReplyHidden(uri: string): boolean {
  return !!state.hidden[uri]
}

export function noteHiddenReplies(uris: readonly string[]) {
  for (const uri of uris) if (state.hidden[uri] === undefined) setState('hidden', uri, true)
}

export function setHiddenLocally(uri: string, hidden: boolean) {
  setState('hidden', uri, hidden)
}

/** `undefined` when you haven't changed it here: the post's own embed says. */
export function detachedOverride(uri: string): boolean | undefined {
  return state.detached[uri]
}

export function setDetachedLocally(uri: string, detached: boolean | undefined) {
  setState('detached', uri, detached)
}
