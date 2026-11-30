import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  createHiddenFeedGenerator,
  createHiddenStarterPack,
  createHiddenVerification,
  deleteAudienceRecord,
  type FeedGeneratorView,
  getHiddenStarterPack,
  listHiddenFeedGenerators,
  listHiddenStarterPacks,
  listHiddenVerifications,
  listOwnListOptOuts,
  type ListOptOutView,
  optOutOfHiddenList,
  type StarterPackView,
  type VerificationView,
  verificationHolds,
} from '#/horizon/umbrae/audience-records'
import {followersSpace, isCommunitySpace} from '#/horizon/umbrae/rules/space'
import {SpaceRef} from '#/horizon/umbrae/rules/uri'

import {myCommunities} from './umbrae-communities'
import {ownGroups} from './umbrae-groups'
import {readyCommunitySpace} from './umbrae-lists'

/*
 * Umbrae v0.10.6's records for an audience: vouches (verifications), feeds,
 * starter packs, and opt-outs from a list's starter packs. Each is written
 * in one of your own spaces (followers, a group, or your space in a
 * community you write in) and read through prism, which shows each only to
 * people in that audience.
 */

export type {FeedGeneratorView, ListOptOutView, StarterPackView, VerificationView}

function need() {
  const c = getCurrentClients()
  if (!c) throw new Error('Signed out.')
  return c
}

/* Bumped after each write, so open views read again. */
const store = createRoot(() => {
  const [version, setVersion] = createSignal(0)
  return {version, bump: () => setVersion((v) => v + 1)}
})
export const umbraeRecordsVersion = store.version

/** Who a record can be for: your followers, your groups, and communities you write in. */
export function audienceChoices(): {value: string; label: string}[] {
  const did = getCurrentClients()?.did
  const out: {value: string; label: string}[] = []
  const followers = did ? followersSpace(did) : undefined
  if (followers?.ok) out.push({value: followers.value.toString(), label: 'Your Umbrae followers'})
  for (const g of ownGroups() ?? []) {
    const value = g.space.toString()
    if (!out.some((o) => o.value === value)) out.push({value, label: g.name?.trim() || 'Unnamed group'})
  }
  for (const c of (myCommunities() ?? []).filter((x) => x.role === 'writer')) out.push({value: c.space, label: `Everyone in ${c.name}`})
  return out
}

async function readySpace(value: string): Promise<SpaceRef> {
  const c = need()
  const ref = SpaceRef.parse(value)
  if (!ref.ok) throw new Error('That audience can’t hold it.')
  if (isCommunitySpace(ref.value)) await readyCommunitySpace(c.pdsClient, c.did, ref.value)
  return ref.value
}

/* ---- Vouches ---- */

/**
 * Vouches for `subject` you may see, only those that still match their
 * public handle and display name (a stale one would mislead).
 */
export async function vouchesFor(subject: {did: string; handle?: string; displayName?: string}): Promise<VerificationView[]> {
  const c = need()
  const all = await listHiddenVerifications(c.pdsClient, {subject: subject.did})
  return all.filter((v) => verificationHolds(v, () => true, subject))
}

export async function vouchFor(subject: {did: string; handle: string; displayName?: string}, audience: string): Promise<void> {
  const c = need()
  await createHiddenVerification(c.pdsClient, await readySpace(audience), {did: subject.did, handle: subject.handle, displayName: subject.displayName ?? ''})
  store.bump()
}

/** Delete one of your own vouches, feeds, starter packs or opt-outs. */
export async function removeUmbraeRecord(uri: string): Promise<void> {
  const c = need()
  await deleteAudienceRecord(c.pdsClient, uri)
  store.bump()
}

/* ---- Feeds ---- */

export async function umbraeFeeds(scope?: {space?: string; community?: string}): Promise<FeedGeneratorView[]> {
  return listHiddenFeedGenerators(need().pdsClient, scope)
}

export async function makeUmbraeFeed(input: {audience: string; service: string; displayName: string; description?: string}): Promise<{uri: string}> {
  const c = need()
  const made = await createHiddenFeedGenerator(c.pdsClient, await readySpace(input.audience), {service: input.service, displayName: input.displayName, description: input.description})
  store.bump()
  return made
}

/* ---- Starter packs ---- */

export async function umbraeStarterPacks(scope?: {space?: string; community?: string}): Promise<StarterPackView[]> {
  return listHiddenStarterPacks(need().pdsClient, scope)
}

export async function umbraeStarterPack(uri: string) {
  return getHiddenStarterPack(need().pdsClient, uri)
}

export async function makeUmbraeStarterPack(input: {audience: string; name: string; description?: string; list: string; feeds?: {uri: string; cid: string}[]}): Promise<{uri: string}> {
  const c = need()
  const made = await createHiddenStarterPack(c.pdsClient, await readySpace(input.audience), {name: input.name, description: input.description, list: input.list, feeds: input.feeds})
  store.bump()
  return made
}

/* ---- Opt-outs ---- */

export async function myListOptOuts(): Promise<ListOptOutView[]> {
  return listOwnListOptOuts(need().pdsClient)
}

/** Leave yourself out of the starter packs built on this Umbrae list. */
export async function optOutOfList(list: {uri: string; cid: string}): Promise<{uri: string}> {
  const c = need()
  const made = await optOutOfHiddenList(c.pdsClient, list)
  store.bump()
  return made
}
