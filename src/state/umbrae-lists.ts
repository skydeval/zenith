import {createRoot, createSignal} from 'solid-js'

import {type Client} from '@atproto/lex'

import {CommunityError, communityForSpace, ensureOwnCommunitySpace} from '#/horizon/umbrae/communities'
import {ensureFollowersGroup} from '#/horizon/umbrae/followers'
import {isCommunitySpace, isFollowersSpace} from '#/horizon/umbrae/rules/space'
import {SpaceRef} from '#/horizon/umbrae/rules/uri'
import {applySubscribedHiddenLists, getHiddenListSubscriptions, isSubscribedToHiddenList, subscribeHiddenListSubscriptions, subscribeToHiddenList, unsubscribeFromHiddenList} from '#/horizon/umbrae/list-subscriptions'
import {getHiddenListAvatar} from '#/horizon/umbrae/list-avatar'
import {type BlobRef} from '#/horizon/umbrae/rules/social'
import {uploadBlob} from '#/lib/api/upload-blob'
import {listSpacesForLists} from '../horizon/umbrae'
import {groupName} from './umbrae-groups'
import {myCommunity} from './umbrae-communities'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  addToHiddenList,
  createHiddenList,
  deleteHiddenList,
  getHiddenLists,
  HIDDEN_LIST_VIEW_CID,
  type HiddenList,
  hiddenListAction,
  hiddenListViewUri,
  isHiddenListViewUri,
  loadHiddenLists,
  removeFromHiddenList,
  updateHiddenList,
} from '#/horizon/umbrae/lists'
import {isModPurpose, type ListAction, type Purpose} from '#/horizon/umbrae/rules/list'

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

/* An older block or mute list is a moderation list too (Umbrae 0.10), with that as its default. */
export const HIDDEN_PURPOSE_LABEL: Record<Purpose, string> = {
  mod: 'Umbrae moderation list',
  block: 'Umbrae moderation list',
  mute: 'Umbrae moderation list',
  curate: 'Umbrae user list',
  reference: 'Umbrae starter pack list',
}

/** The purposes a moderation list can have, older ones included. */
export const HIDDEN_MOD_PURPOSES: Purpose[] = ['mod', 'block', 'mute']

export {isModPurpose}
export type {ListAction}

/* An uploaded blob, as the list record names it. */
function listBlob(blob: unknown): BlobRef {
  const b = blob as {ref?: {$link?: string; toString(): string}; mimeType?: string; size?: number}
  const cid = b.ref?.$link ?? String(b.ref)
  if (!cid || !b.mimeType || typeof b.size !== 'number') throw new Error('The picture couldn’t be uploaded.')
  return {cid, mimeType: b.mimeType, size: b.size}
}

/** A picture ready to upload: its data address and type. */
export type ListPicture = {path: string; mime: string}

async function uploadListPicture(pds: Client, picture: ListPicture): Promise<BlobRef> {
  return listBlob((await uploadBlob(pds, picture.path, picture.mime)).blob)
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
  await loadHiddenLists(c.pdsClient, c.did, await listSpacesForLists(c.pdsClient, c.did))
  bump()
}

/** Signal a load that happened elsewhere (the host's first read). */
export const hiddenListsChanged = bump

/** Changes whenever the Umbrae lists are read or changed: a view showing mutes and blocks from them reads again. */
export const hiddenListsVersion = version

/*
 * A list shared with a community lives in your own space for that community,
 * which is made and announced to the community's app the first time it's
 * needed (writers only), as a post there does.
 */
export async function readyCommunitySpace(pds: Client, did: string, space: SpaceRef) {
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

/*
 * `space`: a group or community to share it with (v0.7.0); Only me without
 * one. A moderation list applies to you through your own subscription to
 * it, made with `action` (Umbrae 0.10); without one (as Lists makes them:
 * a moderation list is just that, and how it's used is each subscriber's
 * choice, its maker's too, on its page) it applies to nobody yet. `picture` is uploaded and written with the list in one go.
 */
export async function makeHiddenList(
  opts: ({purpose: 'mod'; action?: ListAction} | {purpose: 'curate' | 'reference'}) & {name: string; description?: string; members?: string[]; space?: string; picture?: ListPicture},
): Promise<HiddenList> {
  const c = need()
  const ref = opts.space ? SpaceRef.parse(opts.space) : undefined
  if (ref && !ref.ok) throw new Error('That group can’t hold a list.')
  if (ref && isCommunitySpace(ref.value)) await readyCommunitySpace(c.pdsClient, c.did, ref.value)
  if (ref && isFollowersSpace(ref.value)) await ensureFollowersGroup(c.pdsClient, c.did)
  const avatar = opts.picture ? await uploadListPicture(c.pdsClient, opts.picture) : undefined
  const common = {name: opts.name, description: opts.description, avatar, space: ref?.value}
  /* A reference list (v0.10.6) is a user list for starter packs, whose people can ask to be left out; the shared writer takes its purpose as given. */
  const made = await createHiddenList(c.pdsClient, c.did, opts.purpose === 'mod' ? ({...common, purpose: 'mod', action: opts.action} as {purpose: 'mod'; action: ListAction} & typeof common) : ({...common, purpose: opts.purpose} as {purpose: 'curate'} & typeof common))
  for (const did of opts.members ?? []) await addToHiddenList(c.pdsClient, c.did, fresh(made), did)
  bump()
  return fresh(made)
}

/** `picture`: a new one to upload, null to remove it, or left out to keep it. */
export async function editHiddenList(list: HiddenList, opts: {name: string; description?: string; members?: string[]; picture?: ListPicture | null}): Promise<void> {
  const c = need()
  const renamed = opts.name !== list.list.name || (opts.description ?? '') !== (list.list.description ?? '')
  if (renamed || opts.picture !== undefined) {
    const avatar = opts.picture === undefined ? undefined : opts.picture === null ? null : await uploadListPicture(c.pdsClient, opts.picture)
    await updateHiddenList(c.pdsClient, c.did, list, {name: opts.name, description: opts.description, ...(avatar !== undefined ? {avatar} : {})})
    forgetListPicture(list.uri)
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

/*
 * Subscribe or unsubscribe. A moderation list needs `action`, mute or block,
 * asked before subscribing (a subscription without one applies nothing);
 * subscribing again with the other action switches it. A user list takes
 * none. It applies at once.
 */
export async function setSubscribed(list: {uri: string; cid?: string}, on: boolean, action?: ListAction): Promise<void> {
  const c = need()
  if (on) {
    /* Readers match a subscription by address, never by CID. */
    await subscribeToHiddenList(c.pdsClient, {uri: list.uri, cid: list.cid ?? HIDDEN_LIST_VIEW_CID}, action ? {action} : {})
  } else await unsubscribeFromHiddenList(c.pdsClient, list.uri)
  await applySubscribedHiddenLists(c.pdsClient, c.did, c.appviewClient).catch(() => undefined)
  bump()
}

/** How a list applies to you now: mute, block or nothing. */
export function myListAction(list: HiddenList): ListAction | undefined {
  subs()
  version()
  return hiddenListAction(getCurrentClients()?.did, list)
}

/** Your subscription's action on any list, yours or someone else's; undefined without one. */
export function subscriptionAction(listUri: string): ListAction | undefined {
  subs()
  return getHiddenListSubscriptions(getCurrentClients()?.did).find((s) => s.list.uri === listUri)?.action
}

/** Switch how one of your own moderation lists applies to you. */
export async function setMyListAction(list: HiddenList, action: ListAction): Promise<void> {
  await setSubscribed({uri: list.uri}, true, action)
}

/* ---- List pictures (Umbrae 0.10): only through the list's own space ---- */

const pictures = createRoot(() => {
  const [map, setMap] = createSignal(new Map<string, string | null>(), {equals: false})
  return {map, setMap}
})
const loadingPictures = new Set<string>()

function forgetListPicture(uri: string) {
  const old = pictures.map().get(uri)
  if (old) URL.revokeObjectURL(old)
  pictures.setMap((m) => (m.delete(uri), m))
}

/** A list's picture as an image address, once loaded; undefined while loading or without one. */
export function listPicture(list: HiddenList): string | undefined {
  const known = pictures.map().get(list.uri)
  if (known !== undefined) return known ?? undefined
  if (!list.list.avatar || loadingPictures.has(list.uri)) return undefined
  const c = getCurrentClients()
  if (!c) return undefined
  loadingPictures.add(list.uri)
  void getHiddenListAvatar(c.pdsClient, list).then(
    (url) => pictures.setMap((m) => m.set(list.uri, url ?? null)),
    () => pictures.setMap((m) => m.set(list.uri, null)),
  ).finally(() => loadingPictures.delete(list.uri))
  return undefined
}

/** Who can see one of your lists, in words: only you, or the group or community it's shared with. */
export function hiddenListAudience(l: HiddenList): string {
  if (!l.space) return 'only you can see it'
  const name = groupName(l.space)
  if (name === 'Only me') return 'only you can see it'
  const community = myCommunity(l.space)
  return community ? `shared with everyone in ${community.name}` : `shared with ${name}`
}
