import {createRoot, createSignal} from 'solid-js'

/*
 * Posts you've quoted. Bluesky doesn't say whether you've quoted a post (it
 * does for likes and reposts), so Horizon remembers the ones you quote from
 * here, per account, on this device, and colours their quote button.
 */
const KEY = (did: string) => `horizon-solid:quoted:${did}`
const MAX = 2000

const state = createRoot(() => {
  const [did, setDid] = createSignal<string>()
  const [uris, setUris] = createSignal<Set<string>>(new Set(), {equals: false})
  return {did, setDid, uris, setUris}
})

function load(did: string): Set<string> {
  try {
    const list = JSON.parse(localStorage.getItem(KEY(did)) ?? '[]') as unknown
    return new Set(Array.isArray(list) ? list.filter((u): u is string => typeof u === 'string') : [])
  } catch {
    return new Set()
  }
}

function forAccount(did: string): Set<string> {
  if (state.did() !== did) {
    state.setDid(did)
    state.setUris(load(did))
  }
  return state.uris()
}

/** Whether this account has quoted the post (from here). Reactive. */
export function isQuoted(did: string, uri: string): boolean {
  return !!did && forAccount(did).has(uri)
}

/** Remember a quote just sent. */
export function markQuoted(did: string, uri: string) {
  if (!did) return
  const set = forAccount(did)
  set.delete(uri)
  set.add(uri)
  /* The newest are kept; the oldest go once there are too many. */
  while (set.size > MAX) set.delete(set.values().next().value as string)
  state.setUris(set)
  try {
    localStorage.setItem(KEY(did), JSON.stringify([...set]))
  } catch {
    /* Storage full or blocked: shown for this visit. */
  }
}
