import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {clearOwnStatus, readOwnStatus, setOwnStatus} from '#/horizon/umbrae/own-profile'
import {type HiddenStatus, STATUS_DEFAULT_MINUTES} from '#/horizon/umbrae/profile'

/*
 * Your Umbrae live status (Umbrae v0.10.6): Bluesky's "live" status, kept in
 * your Umbrae profile space, so only the people who see your Umbrae profile
 * see it. A link and how long it shows; the shared own-profile.ts writes it.
 */
const store = createRoot(() => {
  const [mine, setMine] = createSignal<HiddenStatus | null>()
  return {mine, setMine}
})

/** Your status while it shows; null without one; undefined until read. */
export const myStatus = store.mine

function need() {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  return c
}

/*
 * Your own status comes back checked but flat (the link is just its address,
 * `external`), unlike one served on a profile: shaped the same here, and
 * nothing once its time is up.
 */
export async function loadMyStatus(): Promise<void> {
  const c = need()
  const raw = (await readOwnStatus(c.pdsClient, c.did)) as {status?: string; external?: string; durationMinutes?: number; createdAt?: string} | undefined
  if (!raw?.status || !raw.createdAt) return void store.setMine(null)
  const s: HiddenStatus = {
    status: raw.status,
    createdAt: raw.createdAt,
    ...(raw.durationMinutes ? {durationMinutes: raw.durationMinutes} : {}),
    ...(raw.external ? {external: {uri: raw.external, title: '', description: ''}} : {}),
  }
  store.setMine(statusEnds(s, STATUS_DEFAULT_MINUTES).getTime() > Date.now() ? s : null)
}

/** Go live with `link` for `minutes`. */
export async function setMyStatus(link: {uri: string; title?: string; description?: string}, minutes: number): Promise<void> {
  const c = need()
  await setOwnStatus(c.pdsClient, c.did, {durationMinutes: minutes, link})
  await loadMyStatus()
}

export async function clearMyStatus(): Promise<void> {
  const c = need()
  await clearOwnStatus(c.pdsClient, c.did)
  store.setMine(null)
}

/** When a status stops showing, as a time of day. */
export function statusEnds(s: HiddenStatus, defaultMinutes: number): Date {
  return new Date(new Date(s.createdAt).getTime() + (s.durationMinutes ?? defaultMinutes) * 60_000)
}
