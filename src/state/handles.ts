import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {app} from '../lexicons'

/*
 * Handles for accounts known only by their DID (a system account not signed
 * in on this device, say), looked up once and kept, so a name is shown as
 * @handle, never as a DID. Until the handle comes, a short "an account".
 */
const store = createRoot(() => {
  const [map, setMap] = createSignal(new Map<string, string>(), {equals: false})
  return {map, setMap}
})
const asked = new Set<string>()
let queue: string[] = []
let timer: ReturnType<typeof setTimeout> | undefined

function flush() {
  timer = undefined
  const batch = queue.splice(0, 25)
  if (queue.length) timer = setTimeout(flush, 0)
  const c = getCurrentClients()
  if (!c || !batch.length) return
  void (c.appviewClient.call(app.bsky.actor.getProfiles, {actors: batch} as never) as Promise<unknown>).then(
    (r) => {
      const profiles = (r as {profiles?: {did: string; handle: string}[]}).profiles ?? []
      store.setMap((m) => {
        for (const p of profiles) if (p.handle && p.handle !== 'handle.invalid') m.set(p.did, p.handle)
        return m
      })
    },
    () => batch.forEach((d) => asked.delete(d)),
  )
}

/** The handle for `did`, when known or once looked up. Reactive. */
export function handleOf(did: string, known?: string): string | undefined {
  if (known && known !== 'handle.invalid' && !known.startsWith('did:')) return known
  const found = store.map().get(did)
  if (found) return found
  if (!asked.has(did)) {
    asked.add(did)
    queue.push(did)
    timer ??= setTimeout(flush, 0)
  }
  return undefined
}

/** An account's name as shown: @handle, looked up when only its DID is known. Reactive. */
export function accountLabel(did: string, known?: string): string {
  const h = handleOf(did, known)
  return h ? `@${h}` : 'an account'
}
