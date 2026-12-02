/*
 * Communities (Umbrae v0.8.0, commit 8635cfc): a membership kept by a
 * managing app, named by `{app, key}`, with no account, repo or record of
 * its own. That app may be prism or a PDS managing its own communities
 * (Aurora-Locus); nothing here assumes which.
 *
 * - **Calls** (`tools.umbrae.community.*`): sent through your PDS to the
 *   ref's `app` (`atproto-proxy`), with service auth; params carry only
 *   `key`. A community is found from a ref: `getCommunity` at its app, an
 *   invite link, or `listMyCommunities` at an app you use.
 * - **Writing:** each writer keeps their records for a community in their
 *   own space (`communitySpace(did, ref)`), created with a published
 *   managed policy naming the app, then announced with `registerSpace`
 *   (`ensureOwnCommunitySpace`). Readers don't write.
 * - **Reading:** always through the app. No client can read another
 *   member's community space; the app answers nothing for every account.
 * - **Removal:** takes effect at once at the app. Show what it returns.
 *
 * A space's URI shows only its `c-` key, so the ref behind one is found by
 * computing `communitySkey` for each ref you know (`communityForSpace`).
 *
 * Creating a community is its operator's job, not the app's.
 */

import {type Client} from '@atproto/lex'

import {getGroupPolicy, UmbraeMisconfiguredError} from './groups'
import {createHiddenList, type HiddenList} from './lists'
import {pdsProcedure, pdsQuery, UmbraePdsError} from './pds'
import {createSpace} from './protocol'
import {
  type CommunityRef,
  communitySkey,
  isServiceRef,
  readCommunityRef,
  sameCommunity,
} from './rules/community-key'
import {SPACE_TYPE} from './rules/lexicons'
import {
  checkCommunityPolicy,
  communitySpace,
  isCommunitySpace,
  managedPolicy,
  policyToObject,
} from './rules/space'
import {isValidDid, type SpaceRef} from './rules/uri'

export type {CommunityRef} from './rules/community-key'

/** Umbrae's community methods, served by each community's app. */
export const COMMUNITY_METHODS = {
  getCommunity: 'tools.umbrae.community.getCommunity',
  listMyCommunities: 'tools.umbrae.community.listMyCommunities',
  join: 'tools.umbrae.community.join',
  leave: 'tools.umbrae.community.leave',
  registerSpace: 'tools.umbrae.community.registerSpace',
  registerProfile: 'tools.umbrae.community.registerProfile',
  registerBlocks: 'tools.umbrae.community.registerBlocks',
  listMembers: 'tools.umbrae.community.listMembers',
  decide: 'tools.umbrae.community.decide',
  invite: 'tools.umbrae.community.invite',
  remove: 'tools.umbrae.community.remove',
  cancelInvitation: 'tools.umbrae.community.cancelInvitation',
} as const

const COMMUNITY_ERRORS = [
  'CommunityNotFound',
  'NotAllowed',
  'NotAdmitted',
  'JoinClosed',
  'Removed',
  'NoRequest',
  'SpaceNotFound',
  'ProfileNotFound',
  'BlocksNotFound',
  'InvitationNotPending',
] as const

/** The errors a community's app answers with. */
export type CommunityErrorName = (typeof COMMUNITY_ERRORS)[number]

/**
 * A community call that failed. `reason` is one of the app's errors,
 * `BadRef` for a ref that isn't one, or `Unknown` (with the HTTP status).
 */
export class CommunityError extends Error {
  constructor(
    readonly reason: CommunityErrorName | 'BadRef' | 'Unknown',
    readonly status = 0,
  ) {
    super(`Community call failed: ${reason}`)
    this.name = 'CommunityError'
  }
}

function asCommunityError(error: unknown): unknown {
  if (!(error instanceof UmbraePdsError)) return error
  const known = COMMUNITY_ERRORS.find(name => name === error.error)
  return new CommunityError(known ?? 'Unknown', error.status)
}

export type JoinMode = 'open' | 'request' | 'invite'
export type MembershipState =
  'none' | 'requested' | 'invited' | 'member' | 'removed'
/** Readers only read; writers also post, reply, like and repost. */
export type CommunityRole = 'reader' | 'writer'

/** A community, as its app shows it to you (`getCommunity`). */
export type CommunityDetail = {
  community: CommunityRef
  name: string
  description?: string
  /** Unknown modes read as `invite`, the most closed. */
  joinMode: JoinMode
  /** Shown to anyone the app admits; an unlisted one only to members. */
  listed: boolean
  /**
   * The DID of the account behind the community's labeler (prism's Umbrae
   * v0.10 build: cairn's writer), absent while it names none. It isn't the
   * labeler's Umbrae id.
   */
  labeler?: string
  /**
   * The app's OAuth client ID. A profile space limited by `allowedApps`
   * must list it before `registerProfile`.
   */
  appClientId: string
  viewer: {state: MembershipState; role?: CommunityRole; moderator: boolean}
}

/** A community you're in, as its app lists it (`listMyCommunities`). */
export type CommunityMembership = {
  community: CommunityRef
  name: string
  role: CommunityRole
  moderator: boolean
}

/** One account, as `listMembers` shows it to a moderator. */
export type CommunityMember = {
  did: string
  handle?: string
  role?: CommunityRole
  moderator: boolean
  state: Exclude<MembershipState, 'none'>
  since: string
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

function oneOf<T extends string>(
  v: unknown,
  known: readonly T[],
): T | undefined {
  return known.find(k => k === v)
}

const ROLES = ['reader', 'writer'] as const

function refOf(v: unknown): CommunityRef | undefined {
  try {
    return readCommunityRef(v)
  } catch {
    return undefined
  }
}

/** A community ref, checked; throws `CommunityError` (`BadRef`). */
function checkedRef(ref: CommunityRef): CommunityRef {
  const ok = refOf(ref)
  if (!ok) throw new CommunityError('BadRef')
  return ok
}

export function parseCommunity(raw: unknown): CommunityDetail | undefined {
  const c = (raw ?? {}) as Record<string, unknown>
  const community = refOf(c.community)
  const name = str(c.name)
  const appClientId = str(c.appClientId)
  if (!community || !name || !appClientId) return undefined
  const viewer = (c.viewer ?? {}) as Record<string, unknown>
  const role = oneOf(viewer.role, ROLES)
  const labeler = str(c.labeler)
  return {
    community,
    name,
    ...(str(c.description) ? {description: str(c.description)} : {}),
    joinMode:
      oneOf(c.joinMode, ['open', 'request', 'invite'] as const) ?? 'invite',
    listed: c.listed === true,
    ...(labeler && isValidDid(labeler) ? {labeler} : {}),
    appClientId,
    viewer: {
      state:
        oneOf(viewer.state, [
          'none',
          'requested',
          'invited',
          'member',
          'removed',
        ] as const) ?? 'none',
      ...(role ? {role} : {}),
      moderator: viewer.moderator === true,
    },
  }
}

export function parseMemberships(raw: unknown): CommunityMembership[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(each => {
    const m = (each ?? {}) as Record<string, unknown>
    const community = refOf(m.community)
    const name = str(m.name)
    const role = oneOf(m.role, ROLES)
    if (!community || !name || !role) return []
    return [{community, name, role, moderator: m.moderator === true}]
  })
}

export function parseMembers(raw: unknown): CommunityMember[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(each => {
    const m = (each ?? {}) as Record<string, unknown>
    const did = str(m.did)
    const role = oneOf(m.role, ROLES)
    const state = oneOf(m.state, [
      'member',
      'requested',
      'invited',
      'removed',
    ] as const)
    const since = str(m.since)
    if (!did || !isValidDid(did) || !state || !since) return []
    return [
      {
        did,
        ...(role ? {role} : {}),
        moderator: m.moderator === true,
        state,
        since,
        ...(str(m.handle) ? {handle: str(m.handle)} : {}),
      },
    ]
  })
}

/**
 * The serving app's managing-app ref, loaded on first use so the write path
 * (which needs only `ensureOwnCommunitySpace`) doesn't load the prism
 * client.
 */
async function servingApp(): Promise<string | undefined> {
  const {servingManagingApp} = await import('./profile-scopes')
  return servingManagingApp()
}

// --- Refs you know, by space key ------------------------------------------

const known = new Map<string, CommunityRef>()

/** Spaces of yours known to exist and be registered this session. */
const ownSpaces = new Set<string>()

/** Remember a ref, so a space's `c-` key can be mapped back to it. */
export function rememberCommunity(ref: CommunityRef) {
  const ok = refOf(ref)
  if (ok) known.set(communitySkey(ok), ok)
}

export function resetCommunities() {
  known.clear()
  ownSpaces.clear()
}

async function call<T>(
  ref: CommunityRef,
  run: (key: string, proxy: {proxy: string}) => Promise<T>,
): Promise<T> {
  const {app, key} = checkedRef(ref)
  try {
    return await run(key, {proxy: app})
  } catch (error) {
    throw asCommunityError(error)
  }
}

/**
 * The communities you're in at one app, every page (at most 20). `app`:
 * the app's `did#serviceId`, else the serving app's.
 */
export async function listMyCommunities(
  pds: Client,
  {app}: {app?: string} = {},
): Promise<CommunityMembership[]> {
  const at = app ?? (await servingApp())
  if (!at || !isServiceRef(at)) return []
  const found: CommunityMembership[] = []
  let cursor: string | undefined
  for (let page = 0; page < 20; page++) {
    let out: {communities?: unknown; cursor?: unknown}
    try {
      out = await pdsQuery<{communities?: unknown; cursor?: unknown}>(
        pds,
        COMMUNITY_METHODS.listMyCommunities,
        cursor ? {cursor} : {},
        {proxy: at},
      )
    } catch (error) {
      throw asCommunityError(error)
    }
    // An app lists only its own communities.
    for (const m of parseMemberships(out.communities)) {
      if (m.community.app !== at) continue
      rememberCommunity(m.community)
      found.push(m)
    }
    cursor = typeof out.cursor === 'string' ? out.cursor : undefined
    if (!cursor) break
  }
  return found
}

/**
 * The communities you're in, at each app in `apps` (the serving app's by
 * default). An app that can't be read is left out.
 */
export async function getMyCommunities(
  pds: Client,
  {apps}: {apps?: string[]} = {},
): Promise<CommunityMembership[]> {
  const list = apps ?? [await servingApp()]
  const all = await Promise.all(
    [...new Set(list)].map(app =>
      app ? listMyCommunities(pds, {app}).catch(() => []) : Promise.resolve([]),
    ),
  )
  return all.flat()
}

/**
 * The community behind a community space's `c-` key: one you know, or
 * one you're in at an app in `apps` (the serving app's by default).
 * Undefined if none matches.
 */
export async function communityForSpace(
  pds: Client,
  space: SpaceRef,
  {apps}: {apps?: string[]} = {},
): Promise<CommunityRef | undefined> {
  if (!isCommunitySpace(space)) return undefined
  const held = known.get(space.skey)
  if (held) return held
  await getMyCommunities(pds, {apps})
  return known.get(space.skey)
}

/**
 * A community's name, description, join mode, and your state, role and
 * moderator flag. Throws `CommunityError`; also if the answer is malformed
 * or names another community (`Unknown`).
 */
export async function getCommunity(
  pds: Client,
  ref: CommunityRef,
): Promise<CommunityDetail> {
  const out = await call(ref, (key, proxy) =>
    pdsQuery<unknown>(pds, COMMUNITY_METHODS.getCommunity, {key}, proxy),
  )
  const detail = parseCommunity(out)
  if (!detail || !sameCommunity(detail.community, ref)) {
    throw new CommunityError('Unknown')
  }
  rememberCommunity(detail.community)
  return detail
}

/**
 * Join an open community, ask to join one that takes requests, or accept
 * an invitation. Returns your state: `member` or `requested`.
 */
export async function joinCommunity(
  pds: Client,
  ref: CommunityRef,
): Promise<'member' | 'requested'> {
  const out = await call(ref, (key, proxy) =>
    pdsProcedure<{state?: unknown} | undefined>(
      pds,
      COMMUNITY_METHODS.join,
      {key},
      proxy,
    ),
  )
  rememberCommunity(ref)
  const state = out?.state === 'member' ? 'member' : 'requested'
  // A member's app gets the block list too (v0.10.4). Loaded here so the
  // community calls don't pull in the block writes.
  if (state === 'member') {
    void import('./hidden-blocks')
      .then(m => m.shareHiddenBlocksWith(pds, pds.assertDid, ref))
      .catch(() => {})
  }
  return state
}

/** Leave, withdraw a request, or decline an invitation. */
export async function leaveCommunity(pds: Client, ref: CommunityRef) {
  await call(ref, (key, proxy) =>
    pdsProcedure(pds, COMMUNITY_METHODS.leave, {key}, proxy),
  )
}

/**
 * Tell the app your community space exists, so it syncs it at once
 * (writers only).
 */
export async function registerCommunitySpace(pds: Client, ref: CommunityRef) {
  await call(ref, (key, proxy) =>
    pdsProcedure(pds, COMMUNITY_METHODS.registerSpace, {key}, proxy),
  )
}

/**
 * Hand the app your hidden profile, with a fresh delegation token for your
 * profile space (members only).
 */
export async function registerCommunityProfile(
  pds: Client,
  ref: CommunityRef,
  delegationToken: string,
) {
  await call(ref, (key, proxy) =>
    pdsProcedure(
      pds,
      COMMUNITY_METHODS.registerProfile,
      {key, delegationToken},
      proxy,
    ),
  )
}

/**
 * Hand the app your hidden block list (v0.10.4), with a fresh delegation
 * token for your block space (members only). The app answers
 * `BlocksNotFound` when it can't sync the space, and drops the list it
 * held.
 */
export async function registerCommunityBlocks(
  pds: Client,
  ref: CommunityRef,
  delegationToken: string,
) {
  await call(ref, (key, proxy) =>
    pdsProcedure(
      pds,
      COMMUNITY_METHODS.registerBlocks,
      {key, delegationToken},
      proxy,
    ),
  )
}

/** Members, requests, invitations or removals, paged (moderators only). */
export async function listCommunityMembers(
  pds: Client,
  ref: CommunityRef,
  {
    state,
    limit,
    cursor,
  }: {
    state?: Exclude<MembershipState, 'none'>
    limit?: number
    cursor?: string
  } = {},
): Promise<{members: CommunityMember[]; cursor?: string}> {
  const out = await call(ref, (key, proxy) =>
    pdsQuery<{members?: unknown; cursor?: unknown}>(
      pds,
      COMMUNITY_METHODS.listMembers,
      {
        key,
        ...(state ? {state} : {}),
        ...(limit ? {limit: String(limit)} : {}),
        ...(cursor ? {cursor} : {}),
      },
      proxy,
    ),
  )
  return {
    members: parseMembers(out.members),
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}

/**
 * Accept or refuse a request to join (moderators only). Returns their
 * state: `member` or `none`.
 */
export async function decideCommunityRequest(
  pds: Client,
  ref: CommunityRef,
  did: string,
  accept: boolean,
): Promise<'member' | 'none'> {
  const out = await call(ref, (key, proxy) =>
    pdsProcedure<{state?: unknown} | undefined>(
      pds,
      COMMUNITY_METHODS.decide,
      {key, did, accept},
      proxy,
    ),
  )
  return out?.state === 'member' ? 'member' : 'none'
}

/**
 * Invite an account (moderators only), as a reader or writer (the
 * community's default when not given); one that already asked becomes a
 * member. Returns their state: `invited` or `member`.
 */
export async function inviteToCommunity(
  pds: Client,
  ref: CommunityRef,
  did: string,
  {role, nameInviter}: {role?: CommunityRole; nameInviter?: boolean} = {},
): Promise<'invited' | 'member'> {
  const out = await call(ref, (key, proxy) =>
    pdsProcedure<{state?: unknown} | undefined>(
      pds,
      COMMUNITY_METHODS.invite,
      /* The invitation names its moderator only when asked (Umbrae 0.11). */
      {key, did, ...(role ? {role} : {}), ...(nameInviter ? {nameInviter: true} : {})},
      proxy,
    ),
  )
  return out?.state === 'member' ? 'member' : 'invited'
}

/**
 * Withdraw a pending invitation (moderators only), as if it was never
 * sent: the account isn't removed, so it can be invited again or join an
 * open community. `InvitationNotPending` once it's been answered.
 */
export async function cancelCommunityInvitation(
  pds: Client,
  ref: CommunityRef,
  did: string,
): Promise<void> {
  await call(ref, (key, proxy) =>
    pdsProcedure<unknown>(
      pds,
      COMMUNITY_METHODS.cancelInvitation,
      {key, did},
      proxy,
    ),
  )
}

/**
 * Remove a member (moderators only): it takes effect at once at the app,
 * and their posts leave the community.
 */
export async function removeFromCommunity(
  pds: Client,
  ref: CommunityRef,
  did: string,
) {
  await call(ref, (key, proxy) =>
    pdsProcedure(pds, COMMUNITY_METHODS.remove, {key, did}, proxy),
  )
}

// --- Your own community space ---------------------------------------------

function isNotFound(error: unknown): boolean {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'SpaceNotFound' || error.status === 404)
  )
}

/**
 * Your own space for `ref`, ready to write in: made on first use with a
 * published managed policy naming the community's app, then announced to
 * it with `registerSpace`. A space of that key with any other policy (a
 * lookalike) throws `UmbraeMisconfiguredError`; a failed announcement
 * throws `CommunityError` and is tried again next time.
 */
export async function ensureOwnCommunitySpace(
  pds: Client,
  did: string,
  ref: CommunityRef,
): Promise<SpaceRef> {
  const community = checkedRef(ref)
  const made = communitySpace(did, community)
  if (!made.ok) throw new CommunityError('BadRef')
  const space = made.value
  const at = space.toString()
  if (ownSpaces.has(at)) return space
  let exists = true
  try {
    const reason = checkCommunityPolicy(
      space,
      community,
      await getGroupPolicy(pds, space),
    )
    if (reason) throw new UmbraeMisconfiguredError(reason)
  } catch (error) {
    if (!isNotFound(error)) throw error
    exists = false
  }
  if (!exists) {
    await createSpace(pds, {
      spaceType: SPACE_TYPE,
      skey: space.skey,
      policy: policyToObject(managedPolicy(community.app)),
    })
  }
  await registerCommunitySpace(pds, community)
  rememberCommunity(community)
  ownSpaces.add(at)
  return space
}

/**
 * Share a hidden list with a community (Umbrae v0.10.0): the list and its
 * entries go in your own space for it, made and announced if needed. Only
 * writers can share, since only a writer's space is served: a reader
 * throws `CommunityError('NotAllowed')`, so hide the option for readers.
 * Members read it through the community's app. A mod list also subscribes
 * you to it with `action`.
 */
export async function createCommunityList(
  pds: Client,
  community: CommunityRef,
  input: Omit<Parameters<typeof createHiddenList>[2], 'space'>,
): Promise<HiddenList> {
  const did = pds.assertDid
  const ref = checkedRef(community)
  const mine = await getMyCommunities(pds, {apps: [ref.app]})
  const membership = mine.find(m => sameCommunity(m.community, ref))
  if (membership?.role !== 'writer') throw new CommunityError('NotAllowed')
  const space = await ensureOwnCommunitySpace(pds, did, ref)
  return createHiddenList(pds, did, {
    ...input,
    space,
  } as Parameters<typeof createHiddenList>[2])
}
