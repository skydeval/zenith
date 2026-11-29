/*
 * The account's own Umbrae groups, on its own PDS (Umbrae design §7.1, the
 * Umbrae brief's flows). Horizon writes; prism only reads.
 *
 * - Create: a TID skey, `createSpace` with exactly the group policy, the
 *   group's name record, then `putMembers` (the author always included).
 *   If naming or adding members fails, the half-made group is deleted again.
 * - Only-me: skey `self`, personal policy, made on first use.
 * - Every write is preceded by `checkPolicy` on the group as the PDS has it.
 *
 * Names and member lists are read from the PDS, never stored on the device.
 * Errors carry status and error names only, never a group's name or URI.
 */

import {type Client} from '@atproto/lex'

import {nextTidStr} from '#/horizon/tid-clock'
import {UmbraePdsError} from './pds'
import {
  createSpace,
  createSpaceRecord,
  deleteSpace,
  getSpace,
  getSpaceRecord,
  listSpaceMembers,
  listSpaces,
  putSpaceMembers,
  putSpaceRecord,
  removeSpaceMembers,
} from './protocol'
import {GROUP, GROUP_RKEY, SPACE_TYPE} from './rules/lexicons'
import {
  checkPolicy,
  groupPolicy,
  groupSpace,
  isBlocksSpace,
  isFollowersSpace,
  isManaged,
  isOnlyMe,
  isProfileSpace,
  type Misconfigured,
  onlyMePolicy,
  onlyMeSpace,
  type Policy,
  policyFromObject,
  policyToObject,
} from './rules/space'
import {SpaceRef} from './rules/uri'
import {validateRecord} from './rules/validate'

/** putMembers and removeMembers take at most this many per call. */
const MEMBERS_PER_CALL = 100

export type GroupSummary = {
  space: SpaceRef
  name: string | undefined
  description: string | undefined
}

export type Member = {did: string; read: boolean; write: boolean}

/**
 * A group Umbrae won't write into, and why.
 */
export class UmbraeMisconfiguredError extends Error {
  constructor(readonly reason: Misconfigured) {
    super(`This group isn’t set up for hidden posts (${reason})`)
    this.name = 'UmbraeMisconfiguredError'
  }
}

function unwrap<T>(r: {ok: true; value: T} | {ok: false; error: unknown}): T {
  if (!r.ok) throw new UmbraePdsError(0, 'InvalidGroup')
  return r.value
}

/** The group's policy as the PDS has it. */
export async function getGroupPolicy(
  pdsClient: Client,
  space: SpaceRef,
): Promise<Policy> {
  const out = await getSpace(pdsClient, space.toString())
  const policy = policyFromObject(out.policy)
  if (!policy.ok) throw new UmbraeMisconfiguredError('WrongPolicy')
  return policy.value
}

/**
 * Check a group is one Umbrae posts into, before writing (design §7.1).
 * Throws `UmbraeMisconfiguredError` otherwise.
 */
export async function assertGroupPolicy(
  pdsClient: Client,
  space: SpaceRef,
): Promise<void> {
  const reason = checkPolicy(space, await getGroupPolicy(pdsClient, space))
  if (reason) throw new UmbraeMisconfiguredError(reason)
}

/**
 * The account's own groups (not only-me), with their names, newest first.
 */
export async function listOwnGroups(
  pdsClient: Client,
  did: string,
): Promise<GroupSummary[]> {
  const spaces: SpaceRef[] = []
  let cursor: string | undefined
  for (let page = 0; page < 20; page++) {
    const out = await listSpaces(pdsClient, {
      spaceDid: did,
      spaceType: SPACE_TYPE,
      limit: 100,
      cursor,
    })
    for (const view of out.spaces ?? []) {
      if (typeof view.space !== 'string') continue
      const space = SpaceRef.parse(view.space)
      // Only-me, the followers audience, the profile space, the block
      // space and managed spaces (everyone, a community) aren't groups the
      // account names.
      if (
        space.ok &&
        space.value.authority === did &&
        !isOnlyMe(space.value) &&
        !isFollowersSpace(space.value) &&
        !isProfileSpace(space.value) &&
        !isBlocksSpace(space.value) &&
        !isManaged(space.value)
      ) {
        spaces.push(space.value)
      }
    }
    cursor = out.cursor
    if (!cursor) break
  }
  spaces.sort((a, b) => (a.skey < b.skey ? 1 : -1))
  return Promise.all(
    spaces.map(async space => ({
      space,
      ...(await readGroupName(pdsClient, space)),
    })),
  )
}

/** A group's name record, or nothing when it has none or can't be read. */
async function readGroupName(
  pdsClient: Client,
  space: SpaceRef,
): Promise<{name: string | undefined; description: string | undefined}> {
  try {
    const out = await getSpaceRecord(pdsClient, {
      space: space.toString(),
      repo: space.authority,
      collection: GROUP,
      rkey: GROUP_RKEY,
    })
    const value = out.value ?? {}
    return {
      name: typeof value.name === 'string' ? value.name : undefined,
      description:
        typeof value.description === 'string' ? value.description : undefined,
    }
  } catch {
    return {name: undefined, description: undefined}
  }
}

function groupRecord(
  space: SpaceRef,
  name: string,
  description: string | undefined,
  createdAt: string,
): Record<string, unknown> {
  const record = {
    $type: GROUP,
    name,
    ...(description ? {description} : {}),
    createdAt,
  }
  // The same checks every reader applies; throws `Invalid` with the rule.
  validateRecord(
    unwrap(space.record(space.authority, GROUP, GROUP_RKEY)),
    record,
  )
  return record
}

async function putMembersInChunks(
  pdsClient: Client,
  space: SpaceRef,
  dids: string[],
) {
  const members = dids.map(did => ({did, read: true, write: true}))
  for (let i = 0; i < members.length; i += MEMBERS_PER_CALL) {
    await putSpaceMembers(
      pdsClient,
      space.toString(),
      members.slice(i, i + MEMBERS_PER_CALL),
    )
  }
}

/**
 * Create a group with its name and members. The author is always a member.
 * Returns the group's ref.
 */
export async function createGroup(
  pdsClient: Client,
  did: string,
  {
    name,
    description,
    members,
    now = () => new Date().toISOString(),
  }: {
    name: string
    description?: string
    members: string[]
    now?: () => string
  },
): Promise<SpaceRef> {
  const space = unwrap(groupSpace(did, nextTidStr(did)))
  // Checked before anything is written.
  const record = groupRecord(space, name.trim(), description?.trim(), now())
  await createSpace(pdsClient, {
    spaceType: SPACE_TYPE,
    skey: space.skey,
    policy: policyToObject(groupPolicy()),
  })
  try {
    await createSpaceRecord(pdsClient, {
      space: space.toString(),
      repo: did,
      collection: GROUP,
      rkey: GROUP_RKEY,
      record,
    })
    await putMembersInChunks(pdsClient, space, [
      did,
      ...members.filter(m => m !== did),
    ])
  } catch (error) {
    // Never leave a nameless or memberless group behind.
    await deleteGroup(pdsClient, space).catch(() => {})
    throw error
  }
  return space
}

/** Rename a group, or change its description. */
export async function renameGroup(
  pdsClient: Client,
  space: SpaceRef,
  {
    name,
    description,
    now = () => new Date().toISOString(),
  }: {name: string; description?: string; now?: () => string},
): Promise<void> {
  await assertGroupPolicy(pdsClient, space)
  await putSpaceRecord(pdsClient, {
    space: space.toString(),
    repo: space.authority,
    collection: GROUP,
    rkey: GROUP_RKEY,
    record: groupRecord(space, name.trim(), description?.trim(), now()),
  })
}

/** A group's members, as its author's PDS lists them. */
export async function listMembers(
  pdsClient: Client,
  space: SpaceRef,
): Promise<Member[]> {
  const members: Member[] = []
  let cursor: string | undefined
  for (let page = 0; page < 20; page++) {
    const out = await listSpaceMembers(pdsClient, {
      space: space.toString(),
      limit: 1000,
      cursor,
    })
    members.push(...((out.members ?? []) as Member[]))
    cursor = out.cursor
    if (!cursor) break
  }
  return members
}

/** Add members (read and write). */
export async function addMembers(
  pdsClient: Client,
  space: SpaceRef,
  dids: string[],
): Promise<void> {
  await assertGroupPolicy(pdsClient, space)
  await putMembersInChunks(pdsClient, space, dids)
}

/**
 * Remove members. Their posts in the group disappear for everyone, since
 * prism hides a removed writer's records. The author can't be removed.
 */
export async function removeMembers(
  pdsClient: Client,
  space: SpaceRef,
  dids: string[],
): Promise<void> {
  const others = dids.filter(d => d !== space.authority)
  for (let i = 0; i < others.length; i += MEMBERS_PER_CALL) {
    await removeSpaceMembers(
      pdsClient,
      space.toString(),
      others.slice(i, i + MEMBERS_PER_CALL),
    )
  }
}

/**
 * Delete a group. Members' own posts stay in their repos, but nobody can
 * read them any more.
 */
export async function deleteGroup(
  pdsClient: Client,
  space: SpaceRef,
): Promise<void> {
  await deleteSpace(pdsClient, space.toString())
}

/**
 * The account's only-me group, made on first use (design §7.1). Throws
 * `UmbraeMisconfiguredError` if one exists with the wrong policy.
 */
export async function ensureOnlyMe(
  pdsClient: Client,
  did: string,
): Promise<SpaceRef> {
  const space = unwrap(onlyMeSpace(did))
  let policy: Policy | undefined
  try {
    policy = await getGroupPolicy(pdsClient, space)
  } catch (error) {
    if (!(error instanceof UmbraePdsError && error.error === 'SpaceNotFound')) {
      throw error
    }
  }
  if (!policy) {
    await createSpace(pdsClient, {
      spaceType: SPACE_TYPE,
      skey: space.skey,
      policy: policyToObject(onlyMePolicy()),
    })
    return space
  }
  const reason = checkPolicy(space, policy)
  if (reason) throw new UmbraeMisconfiguredError(reason)
  return space
}
