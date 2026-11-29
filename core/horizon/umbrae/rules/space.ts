/*
 * The groups Umbrae creates, and their policies. Ported from Umbrae v0.3.0
 * (`umbrae/src/space.rs` and the parts of `umbrae-core/src/policy.rs` a
 * client needs, commit 33d7f85), with v0.4.2's followers space (commit
 * 7f37066), v0.7.0's everyone space (commit ebffcb8), v0.7.3's profile
 * space (commit 0290eff), and v0.8.0's community spaces (8635cfc); tests
 * in `__tests__/space-test.ts`.
 *
 * | Audience                              | skey        | Policy                                                |
 * |---------------------------------------|-------------|-------------------------------------------------------|
 * | a group                               | a TID       | memberspace, not public, policy and members published |
 * | a private account's approved followers | `followers` | memberspace, as a group                               |
 * | only me                               | `self`      | personalspace                                         |
 * | one author's records for a community  | `c-` + 32 base32 (`communitySkey`) | managedspace naming the community's app, policy published |
 * | everyone with Umbrae                  | `everyone`  | managedspace, policy published                        |
 * | the owner's profile                   | `profile`   | memberspace, as a group, with **no** members          |
 *
 * The profile space holds an account's one hidden profile. Only the owner
 * and the serving app it delegates to read it; members would read the
 * audience list and get past it, so a profile space with any is refused.
 *
 * A managed space's membership is held by its managing app, named in the
 * policy (`did#serviceId`), which the PDS asks through `checkAccess`. That
 * may be prism or a PDS that manages its own communities, so nothing here
 * assumes which. No member records are published.
 *
 * A community has no space of its own: each writer keeps a community
 * space whose policy names the community's app, and only they write in it.
 * The app is its only reader (it answers nothing for any account), so
 * members read the community through the app, never another's space.
 *
 * Publishing the member list puts it in the authority's repo inside the
 * group, so only people who can read the group see it. That is also how the
 * app serving the posts learns who may see them.
 */

import {
  type CommunityRef,
  communitySkey,
  isCommunitySkey,
} from './community-key'
import {
  BLOCKS_SKEY,
  EVERYONE_SKEY,
  FOLLOWERS_SKEY,
  PROFILE_SKEY,
  SPACE_TYPE,
} from './lexicons'
import {
  isValidDid,
  isValidTid,
  type Result,
  SpaceRef,
  type UriError,
} from './uri'

export const PERSONALSPACE_POLICY = 'com.atproto.personalspace.policy'
export const MEMBERSPACE_POLICY = 'com.atproto.memberspace.policy'
export const MANAGEDSPACE_POLICY = 'com.atproto.managedspace.policy'

/** The only-me group's key. */
export const ONLY_ME_SKEY = 'self'

export type MemberPolicy = {
  publicRead: boolean
  publicWrite: boolean
  /** OAuth client IDs allowed to read; any app when undefined. */
  allowedApps: string[] | undefined
  publishPolicy: boolean
  publishMembers: boolean
}

export type ManagedPolicy = {
  /** The `did#serviceId` that answers `checkAccess`. */
  managingApp: string
  publishPolicy: boolean
}

/** A policy Umbrae uses, with defaults filled in. */
export type Policy =
  | {kind: 'personal'}
  | ({kind: 'member'} & MemberPolicy)
  | ({kind: 'managed'} & ManagedPolicy)

/** A `did#serviceId` reference. */
export function isDidServiceRef(s: string): boolean {
  const i = s.indexOf('#')
  if (i < 0) return false
  const frag = s.slice(i + 1)
  return isValidDid(s.slice(0, i)) && /^[A-Za-z0-9_.-]+$/.test(frag)
}

export type PolicyError =
  {kind: 'unsupported'; type: string} | {kind: 'invalid'; field: string}

/**
 * Read a policy object, as `createSpace` or `getSpace` carries it. Unknown
 * fields are dropped.
 */
export function policyFromObject(value: unknown): Result<Policy, PolicyError> {
  if (!isObject(value) || typeof value.$type !== 'string') {
    return {ok: false, error: {kind: 'invalid', field: '$type'}}
  }
  if (value.$type === PERSONALSPACE_POLICY) {
    return {ok: true, value: {kind: 'personal'}}
  }
  if (value.$type === MANAGEDSPACE_POLICY) {
    if (
      typeof value.managingApp !== 'string' ||
      !isDidServiceRef(value.managingApp)
    ) {
      return {ok: false, error: {kind: 'invalid', field: 'managingApp'}}
    }
    if (
      value.publishPolicy !== undefined &&
      typeof value.publishPolicy !== 'boolean'
    ) {
      return {ok: false, error: {kind: 'invalid', field: 'publishPolicy'}}
    }
    return {
      ok: true,
      value: {
        kind: 'managed',
        managingApp: value.managingApp,
        publishPolicy: value.publishPolicy === true,
      },
    }
  }
  if (value.$type !== MEMBERSPACE_POLICY) {
    return {ok: false, error: {kind: 'unsupported', type: value.$type}}
  }
  const bools = [
    'publicRead',
    'publicWrite',
    'publishPolicy',
    'publishMembers',
  ] as const
  for (const field of bools) {
    const v = value[field]
    if (v !== undefined && typeof v !== 'boolean') {
      return {ok: false, error: {kind: 'invalid', field}}
    }
  }
  let allowedApps: string[] | undefined
  if (value.allowedApps !== undefined) {
    if (
      !Array.isArray(value.allowedApps) ||
      !value.allowedApps.every(a => typeof a === 'string' && a.length > 0)
    ) {
      return {ok: false, error: {kind: 'invalid', field: 'allowedApps'}}
    }
    allowedApps = value.allowedApps as string[]
  }
  return {
    ok: true,
    value: {
      kind: 'member',
      publicRead: value.publicRead === true,
      publicWrite: value.publicWrite === true,
      allowedApps,
      publishPolicy: value.publishPolicy === true,
      publishMembers: value.publishMembers === true,
    },
  }
}

/**
 * The normalized policy object, defaults included, as `createSpace` takes
 * it.
 */
export function policyToObject(policy: Policy): Record<string, unknown> {
  if (policy.kind === 'personal') return {$type: PERSONALSPACE_POLICY}
  if (policy.kind === 'managed') {
    return {
      $type: MANAGEDSPACE_POLICY,
      managingApp: policy.managingApp,
      publishPolicy: policy.publishPolicy,
    }
  }
  return {
    $type: MEMBERSPACE_POLICY,
    publicRead: policy.publicRead,
    publicWrite: policy.publicWrite,
    ...(policy.allowedApps ? {allowedApps: policy.allowedApps} : {}),
    publishPolicy: policy.publishPolicy,
    publishMembers: policy.publishMembers,
  }
}

/**
 * A group's ref. The key must be a TID.
 */
export function groupSpace(
  author: string,
  skey: string,
): Result<SpaceRef, UriError> {
  if (!isValidTid(skey)) return {ok: false, error: 'InvalidSkey'}
  return SpaceRef.create(author, SPACE_TYPE, skey)
}

/**
 * A private account's followers space. It takes the group policy; approved
 * followers are members with read and write.
 */
export function followersSpace(author: string): Result<SpaceRef, UriError> {
  return SpaceRef.create(author, SPACE_TYPE, FOLLOWERS_SKEY)
}

export function isFollowersSpace(space: SpaceRef): boolean {
  return space.spaceType === SPACE_TYPE && space.skey === FOLLOWERS_SKEY
}

/**
 * `author`'s own space for `community`. Create it with `managedPolicy`
 * naming the community's app before the first write there, then call
 * `tools.umbrae.community.registerSpace`.
 */
export function communitySpace(
  author: string,
  community: CommunityRef,
): Result<SpaceRef, UriError> {
  return SpaceRef.create(author, SPACE_TYPE, communitySkey(community))
}

/**
 * Whether `space` has a community space's shape: `tools.umbrae.space` with
 * a `c-` key. Which community it is takes the ref
 * (`checkCommunityPolicy`).
 */
export function isCommunitySpace(space: SpaceRef): boolean {
  return space.spaceType === SPACE_TYPE && isCommunitySkey(space.skey)
}

/**
 * Check that `space` is a member's space for `community`: its key is
 * `communitySkey(community)` and its published policy is a managed one
 * naming the community's app. A lookalike naming another app fails.
 */
export function checkCommunityPolicy(
  space: SpaceRef,
  community: CommunityRef,
  policy: Policy,
): Misconfigured | undefined {
  if (space.spaceType !== SPACE_TYPE) return 'NotUmbrae'
  if (space.skey !== communitySkey(community)) return 'WrongPolicy'
  if (policy.kind !== 'managed') return 'WrongPolicy'
  if (policy.managingApp !== community.app) return 'WrongPolicy'
  return policy.publishPolicy ? undefined : 'Unpublished'
}

/** An account's "everyone with Umbrae" space. */
export function everyoneSpace(owner: string): Result<SpaceRef, UriError> {
  return SpaceRef.create(owner, SPACE_TYPE, EVERYONE_SKEY)
}

export function isEveryoneSpace(space: SpaceRef): boolean {
  return space.spaceType === SPACE_TYPE && space.skey === EVERYONE_SKEY
}

/** An account's profile space: the group policy, and no members. */
export function profileSpace(owner: string): Result<SpaceRef, UriError> {
  return SpaceRef.create(owner, SPACE_TYPE, PROFILE_SKEY)
}

export function isProfileSpace(space: SpaceRef): boolean {
  return space.spaceType === SPACE_TYPE && space.skey === PROFILE_SKEY
}

/**
 * An account's block space (v0.10.4): its hidden blocks (native
 * `app.bsky.graph.block` records) and nothing else. Created with the
 * personalspace policy before the first block. The owner hands it to every
 * app that gates its hidden content, and to community apps through
 * `tools.umbrae.community.registerBlocks`.
 */
export function blocksSpace(owner: string): Result<SpaceRef, UriError> {
  return SpaceRef.create(owner, SPACE_TYPE, BLOCKS_SKEY)
}

export function isBlocksSpace(space: SpaceRef): boolean {
  return space.spaceType === SPACE_TYPE && space.skey === BLOCKS_SKEY
}

/** Whether the space's members come from a managing app. */
export function isManaged(space: SpaceRef): boolean {
  return isCommunitySpace(space) || isEveryoneSpace(space)
}

/**
 * The policy a community or everyone space is created with. For an
 * everyone space, the app answers read for any admitted account and write
 * for the owner; for a community space, the community's app is its only
 * reader.
 */
export function managedPolicy(managingApp: string): Policy {
  return {kind: 'managed', managingApp, publishPolicy: true}
}

export function onlyMeSpace(author: string): Result<SpaceRef, UriError> {
  return SpaceRef.create(author, SPACE_TYPE, ONLY_ME_SKEY)
}

export function isOnlyMe(space: SpaceRef): boolean {
  return space.skey === ONLY_ME_SKEY
}

/**
 * The policy a group is created with. `allowedApps` limits which apps may
 * read (by attested client ID); undefined allows any app a member uses.
 */
export function groupPolicy(allowedApps?: string[]): Policy {
  return {
    kind: 'member',
    publicRead: false,
    publicWrite: false,
    allowedApps,
    publishPolicy: true,
    publishMembers: true,
  }
}

export function onlyMePolicy(): Policy {
  return {kind: 'personal'}
}

/**
 * Why a group isn't one Umbrae will post into or show.
 */
export type Misconfigured =
  | 'NotUmbrae'
  /** Anyone could read it: posts there wouldn't be hidden. */
  | 'PublicRead'
  | 'PublicWrite'
  /** A group must publish its policy and member list to its members. */
  | 'Unpublished'
  | 'WrongPolicy'

/**
 * Check that `policy` is what Umbrae expects for `space`. Checked before
 * every write.
 */
export function checkPolicy(
  space: SpaceRef,
  policy: Policy,
): Misconfigured | undefined {
  if (space.spaceType !== SPACE_TYPE) return 'NotUmbrae'
  if (isManaged(space)) {
    if (policy.kind !== 'managed') return 'WrongPolicy'
    return policy.publishPolicy ? undefined : 'Unpublished'
  }
  if (isOnlyMe(space) || isBlocksSpace(space)) {
    return policy.kind === 'personal' ? undefined : 'WrongPolicy'
  }
  if (policy.kind !== 'member') return 'WrongPolicy'
  if (policy.publicRead) return 'PublicRead'
  if (policy.publicWrite) return 'PublicWrite'
  if (!(policy.publishPolicy && policy.publishMembers)) return 'Unpublished'
  return isValidTid(space.skey) ||
    space.skey === FOLLOWERS_SKEY ||
    space.skey === PROFILE_SKEY
    ? undefined
    : 'WrongPolicy'
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
