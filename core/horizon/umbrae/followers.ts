/*
 * A private account's followers (Umbrae v0.4.2): one group with the fixed key
 * `followers`, made on first use with exactly the group policy. Approved
 * followers are its members with read and write, so they can reply, like and
 * repost, and (as on locked accounts elsewhere) see each other. "Private
 * account" is only a compose default; the account keeps its public side.
 *
 * Approving someone is adding them; removing a follower takes away their
 * access to every followers-only post, and their own replies there vanish
 * for everyone (prism hides a removed writer's records).
 *
 * Nothing here is stored on the device: the group and its members are read
 * from the PDS.
 */

import {type Client} from '@atproto/lex'

import {
  addMembers,
  getGroupPolicy,
  listMembers,
  type Member,
  removeMembers,
  UmbraeMisconfiguredError,
} from './groups'
import {handToPrism} from './handoff'
import {UmbraePdsError} from './pds'
import {createSpace, putSpaceMembers} from './protocol'
import {SPACE_TYPE} from './rules/lexicons'
import {
  checkPolicy,
  followersSpace,
  groupPolicy,
  policyToObject,
} from './rules/space'
import {type SpaceRef} from './rules/uri'

function ref(did: string): SpaceRef {
  const space = followersSpace(did)
  if (!space.ok) throw new UmbraePdsError(0, 'InvalidGroup')
  return space.value
}

function isNotFound(error: unknown): boolean {
  return error instanceof UmbraePdsError && error.error === 'SpaceNotFound'
}

/**
 * The account's followers group, or `undefined` when it has none yet.
 * Throws `UmbraeMisconfiguredError` if one exists with the wrong policy.
 */
export async function getFollowersGroup(
  pdsClient: Client,
  did: string,
): Promise<SpaceRef | undefined> {
  const space = ref(did)
  try {
    const reason = checkPolicy(space, await getGroupPolicy(pdsClient, space))
    if (reason) throw new UmbraeMisconfiguredError(reason)
    return space
  } catch (error) {
    if (isNotFound(error)) return undefined
    throw error
  }
}

/**
 * The account's followers group, made on first use: the group policy, then
 * the account itself as its first member.
 */
export async function ensureFollowersGroup(
  pdsClient: Client,
  did: string,
): Promise<SpaceRef> {
  const existing = await getFollowersGroup(pdsClient, did)
  if (existing) return existing
  const space = ref(did)
  await createSpace(pdsClient, {
    spaceType: SPACE_TYPE,
    skey: space.skey,
    policy: policyToObject(groupPolicy()),
  })
  await putSpaceMembers(pdsClient, space.toString(), [
    {did, read: true, write: true},
  ])
  handToPrism(pdsClient, space.toString())
  return space
}

/** The approved followers, without the account itself. */
export async function listFollowers(
  pdsClient: Client,
  did: string,
): Promise<Member[]> {
  const space = await getFollowersGroup(pdsClient, did)
  if (!space) return []
  return (await listMembers(pdsClient, space)).filter(m => m.did !== did)
}

/**
 * Whether to mark `did` as following me privately: one of my approved
 * followers, never myself, and not across a block.
 */
export function followsMePrivately(
  did: string | undefined,
  me: string | undefined,
  followers: string[] | undefined,
  blocked = false,
): boolean {
  return (
    !blocked && !!did && !!me && did !== me && !!followers?.includes(did)
  )
}

/** Approve followers: they can read and reply to followers-only posts. */
export async function approveFollowers(
  pdsClient: Client,
  did: string,
  followers: string[],
): Promise<void> {
  const space = await ensureFollowersGroup(pdsClient, did)
  await addMembers(
    pdsClient,
    space,
    followers.filter(f => f !== did),
  )
}

/** Remove followers. The account itself is never removed. */
export async function removeFollowers(
  pdsClient: Client,
  did: string,
  followers: string[],
): Promise<void> {
  const space = await getFollowersGroup(pdsClient, did)
  if (!space) return
  await removeMembers(pdsClient, space, followers)
}
