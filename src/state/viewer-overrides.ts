import {createSignal} from 'solid-js'

/*
 * Your own recent mutes and blocks, kept for a little while: the AppView
 * takes a moment to know them, so a profile read again right after (or a
 * dialog opened again) would show the old state. What's kept here goes over
 * what the AppView says until it agrees, or for two minutes.
 */
const KEEP_MS = 2 * 60_000

type Viewer = {blocking?: string; muted?: boolean; mutedByList?: {uri: string; name?: string}; blockingByList?: {uri: string; name?: string}}
type Kept = {at: number; patch: Partial<Record<keyof Viewer, unknown>>}

const kept = new Map<string, Kept>()

/*
 * The same changes for what's already on screen, for the whole visit: posts
 * read before you muted or blocked someone carry the old state, so they're
 * moderated with yours on top, and redrawn the moment you change it.
 */
const live = new Map<string, Partial<Record<keyof Viewer, unknown>>>()
const [liveVersion, setLiveVersion] = createSignal(0)

/** Note a change to how you relate to `did` (a key set to undefined is cleared). */
export function noteViewer(did: string, patch: Partial<Record<keyof Viewer, unknown>>) {
  const was = kept.get(did)
  kept.set(did, {at: Date.now(), patch: {...(was && Date.now() - was.at < KEEP_MS ? was.patch : {}), ...patch}})
  live.set(did, {...(live.get(did) ?? {}), ...patch})
  setLiveVersion((n) => n + 1)
}

/** An account (a post's author) with your mutes and blocks of it this visit on top. Reactive. */
export function withLiveViewer<T extends {did: string; viewer?: object}>(a: T): T {
  liveVersion()
  const patch = live.get(a.did)
  if (!patch) return a
  const viewer = {...(a.viewer ?? {})} as Record<string, unknown>
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete viewer[key]
    else viewer[key] = value
  }
  return {...a, viewer}
}

/** A profile with your recent mutes and blocks of it on top of what the AppView sent. */
export function withRecentViewer<T extends {did: string; viewer?: object}>(p: T): T {
  const k = kept.get(p.did)
  if (!k) return p
  if (Date.now() - k.at > KEEP_MS) {
    kept.delete(p.did)
    return p
  }
  const viewer = {...(p.viewer ?? {})} as Record<string, unknown>
  for (const [key, value] of Object.entries(k.patch)) {
    if (value === undefined) delete viewer[key]
    else viewer[key] = value
  }
  return {...p, viewer}
}

/* ---- List memberships you changed ---- */

const memberships = new Map<string, {at: number; item: string | null}>()

/** You added `did` to `list` (its listitem's address) or took them off (null). */
export function noteListMembership(list: string, did: string, item: string | null) {
  memberships.set(`${list} ${did}`, {at: Date.now(), item})
}

/** Your recent change to `did` on `list`, if any: its listitem's address, null when taken off, undefined when unknown. */
export function recentListMembership(list: string, did: string): string | null | undefined {
  const m = memberships.get(`${list} ${did}`)
  if (!m) return undefined
  if (Date.now() - m.at > KEEP_MS) {
    memberships.delete(`${list} ${did}`)
    return undefined
  }
  return m.item
}
