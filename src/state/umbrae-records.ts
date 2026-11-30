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
import {servingManagingApp} from '#/horizon/umbrae/profile-scopes'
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

/*
 * What you just made shows at once: prism lists a new feed or pack a moment
 * after it's written, so until it does (or for two minutes) the one you made
 * is shown from here.
 */
const FRESH_MS = 2 * 60_000
const freshFeeds = new Map<string, {view: FeedGeneratorView; at: number}>()
const freshPacks = new Map<string, {view: StarterPackView & {accounts: string[]}; at: number}>()
const isFresh = (at: number) => Date.now() - at < FRESH_MS

function withFresh<T extends {uri: string}>(served: T[], fresh: Map<string, {view: T; at: number}>, keep: (v: T) => boolean): T[] {
  const out = [...served]
  for (const [uri, f] of fresh) {
    if (!isFresh(f.at) || served.some((s) => s.uri === uri)) fresh.delete(uri)
    else if (keep(f.view)) out.unshift(f.view)
  }
  return out
}

function audienceKind(space: SpaceRef, did: string): string {
  if (isCommunitySpace(space)) return 'community'
  const followers = followersSpace(did)
  return followers.ok && followers.value.toString() === space.toString() ? 'followers' : 'group'
}

/** Whether a feed or pack was made here moments ago and prism may not have it yet. */
export function justMade(uri: string): boolean {
  const f = freshFeeds.get(uri) ?? freshPacks.get(uri)
  return !!f && isFresh(f.at)
}

/* ---- Feeds ---- */

/** Umbrae feeds you may see and read here: those prism answers (any other is never asked). */
export async function umbraeFeeds(scope?: {space?: string; community?: string}): Promise<FeedGeneratorView[]> {
  const [all, prism] = await Promise.all([listHiddenFeedGenerators(need().pdsClient, scope), servingManagingApp()])
  const served = all.filter((f) => f.service === prism)
  return withFresh(served, freshFeeds, (v) => !scope?.space || v.space === scope.space)
}

export async function makeUmbraeFeed(input: {audience: string; service: string; displayName: string; description?: string}): Promise<{uri: string}> {
  const c = need()
  const space = await readySpace(input.audience)
  const made = await createHiddenFeedGenerator(c.pdsClient, space, {service: input.service, displayName: input.displayName, description: input.description})
  const now = new Date().toISOString()
  freshFeeds.set(made.uri, {
    at: Date.now(),
    view: {
      uri: made.uri,
      cid: made.cid ?? '',
      space: space.toString(),
      audience: audienceKind(space, c.did),
      creator: {did: c.did, handle: c.handle},
      indexedAt: now,
      service: input.service,
      displayName: input.displayName.trim(),
      ...(input.description?.trim() ? {description: input.description.trim()} : {}),
      labels: [],
      createdAt: now,
    },
  })
  store.bump()
  return made
}

/* ---- Starter packs ---- */

export async function umbraeStarterPacks(scope?: {space?: string; community?: string}): Promise<StarterPackView[]> {
  const served = await listHiddenStarterPacks(need().pdsClient, scope)
  return withFresh<StarterPackView>(served, freshPacks, (v) => !scope?.space || v.space === scope.space)
}

export async function umbraeStarterPack(uri: string) {
  const served = await getHiddenStarterPack(need().pdsClient, uri)
  const fresh = freshPacks.get(uri)
  if (served) freshPacks.delete(uri)
  return served ?? (fresh && isFresh(fresh.at) ? fresh.view : undefined)
}

/** `list`: your Umbrae list the pack is built on, with the people on it now. */
export async function makeUmbraeStarterPack(input: {
  audience: string
  name: string
  description?: string
  list: {uri: string; rkey: string; members: string[]}
  feeds?: {uri: string; cid: string}[]
}): Promise<{uri: string}> {
  const c = need()
  const space = await readySpace(input.audience)
  /* The pack names its list by key: the list is always in the pack's own repo and space. */
  const made = await createHiddenStarterPack(c.pdsClient, space, {name: input.name, description: input.description, list: input.list.rkey, feeds: input.feeds})
  const now = new Date().toISOString()
  freshPacks.set(made.uri, {
    at: Date.now(),
    view: {
      uri: made.uri,
      cid: made.cid ?? '',
      space: space.toString(),
      audience: audienceKind(space, c.did),
      creator: {did: c.did, handle: c.handle},
      indexedAt: now,
      name: input.name.trim(),
      ...(input.description?.trim() ? {description: input.description.trim()} : {}),
      list: input.list.uri,
      feeds: (input.feeds ?? []).map((f) => f.uri),
      createdAt: now,
      accounts: input.list.members,
    },
  })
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
