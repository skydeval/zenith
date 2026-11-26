import {createSignal} from 'solid-js'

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

export async function makeHiddenList(opts: {purpose: Purpose; name: string; description?: string; members?: string[]}): Promise<HiddenList> {
  const c = need()
  const made = await createHiddenList(c.pdsClient, c.did, opts)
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
