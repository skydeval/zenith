import {createRoot, createSignal} from 'solid-js'

import {type Client} from '@atproto/lex'

import {CommunityError, communityForSpace, ensureOwnCommunitySpace} from '#/horizon/umbrae/communities'
import {isCommunitySpace} from '#/horizon/umbrae/rules/space'
import {SpaceRef} from '#/horizon/umbrae/rules/uri'
import {applySubscribedHiddenLists, isSubscribedToHiddenList, subscribeHiddenListSubscriptions, subscribeToHiddenList, unsubscribeFromHiddenList} from '#/horizon/umbrae/list-subscriptions'
import {groupName} from './umbrae-groups'
import {myCommunity} from './umbrae-communities'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  addToHiddenList,
  createHiddenList,
  deleteHiddenList,
  getHiddenLists,
  type HiddenList,
  hiddenListViewUri,
  isHiddenListViewUri,
  loadHiddenLists,
  removeFromHiddenList,
  updateHiddenList,
} from '#/horizon/umbrae/lists'
import {type Purpose} from '#/horizon/umbrae/rules/list'

/*
 * Your Umbrae lists (v0.4.1), as the shared `umbrae/lists.ts` keeps them:
 * block, mute and user lists in your Only me group, seen by no one else.
 * Every read and write is the shared code's; this only tells the views when they
 * change. Hidden mutes and blocks already apply everywhere through the
 * AppView client's label exemptions wrapper, and a reply or quote across a
 * hidden block is refused by the shared send.
 */
const [version, setVersion] = createSignal(0)
const bump = () => setVersion((v) => v + 1)

export type {HiddenList}
export {hiddenListViewUri, isHiddenListViewUri}

/** The account's Umbrae lists, newest first. */
export function hiddenLists(): HiddenList[] {
  version()
  return getHiddenLists(getCurrentClients()?.did)
}

/** One of them by record key. */
export function hiddenListByKey(rkey: string): HiddenList | undefined {
  return hiddenLists().find((l) => l.rkey === rkey)
}

/** The list a mute or block shown in a view came through, when it's one of yours in Umbrae. */
export function hiddenListAtView(uri: string | undefined): HiddenList | undefined {
  if (!uri || !isHiddenListViewUri(uri)) return undefined
  return hiddenLists().find((l) => hiddenListViewUri(l) === uri)
}

/** A list's page. */
export function hiddenListPath(list: HiddenList): string {
  return `/lists/umbrae/${encodeURIComponent(list.rkey)}`
}

export const HIDDEN_PURPOSE_LABEL: Record<Purpose, string> = {
  block: 'Umbrae block list',
  mute: 'Umbrae mute list',
  curate: 'Umbrae user list',
}

/* The list as the store has it now: the shared writes take entries from the object passed. */
const fresh = (list: HiddenList) => getHiddenLists(getCurrentClients()?.did).find((l) => l.rkey === list.rkey) ?? list

function need() {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  return c
}

/** Read them again (the host reads them at start). */
export async function reloadHiddenLists(): Promise<void> {
  const c = need()
  await loadHiddenLists(c.pdsClient, c.did)
  bump()
}

/** Signal a load that happened elsewhere (the host's first read). */
export const hiddenListsChanged = bump

/*
 * A list shared with a community lives in your own space for that community,
 * which is made and announced to the community's app the first time it's
 * needed (writers only), as a post there does.
 */
async function readyCommunitySpace(pds: Client, did: string, space: SpaceRef) {
  if (space.authority !== did) throw new Error('In a community, you can only write in your own space.')
  const community = await communityForSpace(pds, space)
  if (!community) throw new Error('You’re not in that community.')
  try {
    await ensureOwnCommunitySpace(pds, did, community)
  } catch (error) {
    if (error instanceof CommunityError && error.reason === 'NotAllowed') throw new Error('Only the community’s writers can share lists there.')
    throw error
  }
}

/** `space`: a group or community to share it with (v0.7.0); Only me without one. */
export async function makeHiddenList(opts: {purpose: Purpose; name: string; description?: string; members?: string[]; space?: string}): Promise<HiddenList> {
  const c = need()
  const ref = opts.space ? SpaceRef.parse(opts.space) : undefined
  if (ref && !ref.ok) throw new Error('That group can’t hold a list.')
  if (ref && isCommunitySpace(ref.value)) await readyCommunitySpace(c.pdsClient, c.did, ref.value)
  const made = await createHiddenList(c.pdsClient, c.did, {purpose: opts.purpose, name: opts.name, description: opts.description, space: ref?.value})
  for (const did of opts.members ?? []) await addToHiddenList(c.pdsClient, c.did, fresh(made), did)
  bump()
  return fresh(made)
}

export async function editHiddenList(list: HiddenList, opts: {name: string; description?: string; members?: string[]}): Promise<void> {
  const c = need()
  if (opts.name !== list.list.name || (opts.description ?? '') !== (list.list.description ?? '')) {
    await updateHiddenList(c.pdsClient, c.did, list, {name: opts.name, description: opts.description})
  }
  if (opts.members) {
    const was = list.items.map((i) => i.subject)
    for (const did of opts.members.filter((d) => !was.includes(d))) await addToHiddenList(c.pdsClient, c.did, fresh(list), did)
    for (const did of was.filter((d) => !opts.members!.includes(d))) await removeFromHiddenList(c.pdsClient, c.did, fresh(list), did)
  }
  bump()
}

export async function removeHiddenList(list: HiddenList): Promise<void> {
  const c = need()
  await deleteHiddenList(c.pdsClient, c.did, fresh(list))
  bump()
}

/** Put someone on one of your Umbrae lists, or take them off. */
export async function setOnHiddenList(list: HiddenList, did: string, on: boolean): Promise<void> {
  const c = need()
  if (on) await addToHiddenList(c.pdsClient, c.did, fresh(list), did)
  else await removeFromHiddenList(c.pdsClient, c.did, fresh(list), did)
  bump()
}

/* ---- Lists you subscribe to (v0.7.0) ---- */

const subs = createRoot(() => {
  const [v, setV] = createSignal(0)
  subscribeHiddenListSubscriptions(() => setV((n) => n + 1))
  return v
})

/** Whether you subscribe to `listUri`; undefined until your subscriptions are read. */
export function subscribedTo(listUri: string): boolean | undefined {
  subs()
  return isSubscribedToHiddenList(getCurrentClients()?.did, listUri)
}

/** Subscribe or unsubscribe; a subscribed mute or block list applies at once. */
export async function setSubscribed(list: {uri: string; cid?: string}, on: boolean): Promise<void> {
  const c = need()
  if (on) {
    if (!list.cid) throw new Error('This list can’t be subscribed to yet.')
    await subscribeToHiddenList(c.pdsClient, {uri: list.uri, cid: list.cid})
  } else await unsubscribeFromHiddenList(c.pdsClient, list.uri)
  await applySubscribedHiddenLists(c.pdsClient, c.did).catch(() => undefined)
  bump()
}

/** Who can see one of your lists, in words: only you, or the group or community it's shared with. */
export function hiddenListAudience(l: HiddenList): string {
  if (!l.space) return 'only you can see it'
  const name = groupName(l.space)
  if (name === 'Only me') return 'only you can see it'
  const community = myCommunity(l.space)
  return community ? `shared with everyone in ${community.name}` : `shared with ${name}`
}
