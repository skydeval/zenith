import {createEffect, createRoot, createSignal, on} from 'solid-js'

import {myCommunity} from './umbrae-communities'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {type GroupSummary, listOwnGroups} from '#/horizon/umbrae/groups'
import {isFollowersSpace, onlyMeSpace} from '#/horizon/umbrae/rules/space'
import {SpaceRef} from '#/horizon/umbrae/rules/uri'

import {umbraeAvailable} from '../horizon/umbrae'

/*
 * The account's own Umbrae groups: read
 * once Umbrae is on, kept 30 seconds, read again after a change. Memory
 * only, like every hidden thing.
 */
const STALE_MS = 30_000

const store = createRoot(() => {
  const [groups, setGroups] = createSignal<GroupSummary[]>()
  return {groups, setGroups}
})

/*
 * Read ahead: the moment Umbrae turns on, so the composer's group menu and
 * Settings have them at once.
 */
createRoot(() =>
  createEffect(
    on(umbraeAvailable, (on) => {
      if (on) void refreshOwnGroups()
      else store.setGroups(undefined)
    }),
  ),
)

let readAt = 0
let reading: Promise<GroupSummary[] | undefined> | undefined
let readFor: string | undefined

/** The account's own groups; undefined until read (and read when asked, while Umbrae is on). */
export function ownGroups(): GroupSummary[] | undefined {
  const did = getCurrentClients()?.did
  if (did !== readFor) {
    readFor = did
    readAt = 0
    store.setGroups(undefined)
  }
  if (umbraeAvailable() && Date.now() - readAt > STALE_MS && !reading) void refreshOwnGroups()
  return store.groups()
}

/** Read the account's groups again (after creating, renaming or deleting one). */
export function refreshOwnGroups(): Promise<GroupSummary[] | undefined> {
  const clients = getCurrentClients()
  if (!clients || !umbraeAvailable()) return Promise.resolve(undefined)
  readAt = Date.now()
  const read = listOwnGroups(clients.pdsClient, clients.did).then(
    (list) => {
      if (getCurrentClients()?.did === clients.did) store.setGroups(list)
      return list
    },
    () => {
      readAt = 0
      return undefined
    },
  )
  reading = read
  void read.finally(() => {
    if (reading === read) reading = undefined
  })
  return read
}

/**
 * A group's name for a hidden post's "Hidden · <group>" line
 * useGroupName: "Only me", "Followers" for an account's followers-only
 * posts, the name of one of the account's own groups, or "A group" for
 * another member's group (prism's lists don't carry its name).
 */
export function groupName(ref: string): string {
  const did = getCurrentClients()?.did
  const onlyMe = did ? onlyMeSpace(did) : undefined
  if (onlyMe?.ok && onlyMe.value.toString() === ref) return 'Only me'
  const parsed = SpaceRef.parse(ref)
  if (parsed.ok && isFollowersSpace(parsed.value)) return 'Followers'
  const own = ownGroups()?.find((g) => g.space.toString() === ref)
  if (own) return own.name || 'Untitled group'
  const community = myCommunity(ref)
  return community ? community.name : 'A group'
}
