/*
 * One hidden profile, many audiences (Umbrae v0.7.3, commit 0290eff, with
 * v0.7.4's review fixes, 3045279): a `tools.umbrae.profile` at `self` in
 * your profile space (key `profile`, the group policy, **no** members),
 * listing the audiences that see it. Only you and the serving app you
 * delegate to read the record, so nobody else sees the audience list. Every
 * audience sees the same record, so an edit reaches all of them at once.
 *
 * | Audience  | Who's in it                                        |
 * |-----------|----------------------------------------------------|
 * | followers | your approved followers (your followers space)     |
 * | a group   | the members of one of your own groups              |
 * | community | its members, while you're still one; by its own app |
 * | everyone  | anyone the serving app admits                      |
 *
 * An empty list shows the profile to you alone; deleting it turns it off.
 *
 * - **Raw edits:** a save edits the stored record, so audience entries and
 *   fields this version doesn't know are written back unchanged.
 * - **Keeping the serving app current:** after every write to the profile
 *   space, it gets a fresh delegation for that space, the followers space
 *   and the listed groups, and re-syncs.
 * - **Community audiences** (v0.8.0, `{community: {app, key}}`): only the
 *   community's own app serves them. After every write, each community app
 *   named before or after it gets a fresh delegation through
 *   `registerProfile`. Every such app reads the whole record, audience
 *   list included, so the editor says so before the first community
 *   audience is added. The profile space is made without `allowedApps`,
 *   so no app has to be added to it first.
 * - **A sound profile space:** its policy passes the group rules and it has
 *   no members. Otherwise the profile shows to nobody, you included:
 *   `checkProfileSpace` finds it, `repairProfileSpace` takes the members
 *   off. A wrong policy can't be changed in place, so it's reported.
 *
 * **Moving from copies.** v0.7.0 to v0.7.2 kept one copy per audience
 * (`profile-scopes.ts`); they drifted apart. Once you have (or have
 * deleted) a profile space, every copy is ignored. Before that, the move
 * never shows anyone something they couldn't see:
 * 1. the newest copy's content (by `updatedAt`, else `createdAt`);
 * 2. only the audiences whose copy has the same content (every field but
 *    `createdAt` and `updatedAt`); nothing is carried over from a copy that
 *    differs, pictures included;
 * 3. `saveOwnProfile` writes the record and hands it to the serving app;
 * 4. it returns the audiences that no longer see a profile, for you to add
 *    back explicitly;
 * 5. only once you confirm, `deleteLegacyCopies` deletes every copy.
 */

import {type Client} from '@atproto/lex'
import {t} from '@lingui/core/macro'

import {bytesMatchCid} from './blob-check'
import {getCommunity, registerCommunityProfile} from './communities'
import {ensureFollowersGroup} from './followers'
import {getGroupPolicy, UmbraeMisconfiguredError} from './groups'
import {handToPrism} from './handoff'
import {UmbraePdsError} from './pds'
import {type HiddenProfileInput, hiddenProfileRecord} from './profile'
import {
  type ProfileCopy,
  type ProfileScope,
  ProfileScopeError,
  profileScopeKey,
  profileScopeSpace,
  readOwnProfileScopes,
} from './profile-scopes'
import {
  createSpace,
  deleteSpaceRecord,
  getDelegationToken,
  getSpaceBlob,
  getSpaceRecord,
  listSpaceMembers,
  putSpaceRecord,
  removeSpaceMembers,
  updateSpace,
} from './protocol'
import {toImageUrl} from './read'
import {
  type CommunityRef,
  communityRef,
  sameCommunity,
} from './rules/community-key'
import {
  AUDIENCE_COMMUNITY,
  AUDIENCE_EVERYONE,
  AUDIENCE_FOLLOWERS,
  AUDIENCE_GROUP,
  AUDIENCE_PRIVATE,
  BSKY_STATUS,
  PROFILE,
  SELF_LABELS,
  SELF_RKEY,
  SPACE_TYPE,
  STATUS_LIVE,
} from './rules/lexicons'
import {type BlobRef, type Status} from './rules/social'
import {
  checkPolicy,
  followersSpace,
  groupPolicy,
  type Misconfigured,
  type Policy,
  policyToObject,
  profileSpace,
} from './rules/space'
import {type SpaceRef} from './rules/uri'
import {validateRecord} from './rules/validate'

/**
 * One audience your profile is shown to: the same shape as a legacy copy's
 * scope, so a scope is an audience.
 */
export type Audience = ProfileScope

/** A stable key for an audience, for sets and maps. */
export const audienceKey: (audience: Audience) => string = profileScopeKey

const KNOWN_AUDIENCES = new Set([
  AUDIENCE_FOLLOWERS,
  AUDIENCE_GROUP,
  AUDIENCE_COMMUNITY,
  AUDIENCE_EVERYONE,
  AUDIENCE_PRIVATE,
])

/** The fields a save writes; anything else in the record is kept. */
const EDITED_FIELDS = [
  '$type',
  'displayName',
  'description',
  'pronouns',
  'pronounSets',
  'pronounDisplayMode',
  'website',
  'links',
  'avatar',
  'avatarAlt',
  'banner',
  'bannerAlt',
  'createdAt',
  'updatedAt',
  'audiences',
]

/** Your hidden profile as you edit it. */
export type OwnProfile = {
  /** The stored record, without `audiences`. */
  record: Record<string, unknown>
  /** The audiences it's shown to, that this version knows. */
  audiences: Audience[]
  /**
   * Read from legacy copies: nothing is written yet. Saving moves them to
   * the one profile.
   */
  fromCopies: boolean
  /**
   * On a move from copies: the audiences whose copy differs from the
   * newest, so they won't see a profile unless added back.
   */
  droppedAudiences: Audience[]
}

/** Your profile space's state. */
export type ProfileSpaceState =
  /** Never made: legacy copies still count. */
  | {kind: 'none'}
  /** Made, then deleted: the copies stay ignored. */
  | {kind: 'deleted'}
  | {kind: 'sound'; space: SpaceRef}
  /** Shows the profile to nobody, you included, until it's repaired. */
  | {
      kind: 'broken'
      space: SpaceRef
      reason: Misconfigured | 'HasMembers'
      members: string[]
    }

function isNotFound(error: unknown): boolean {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'SpaceNotFound' ||
      error.error === 'RecordNotFound' ||
      error.status === 404)
  )
}

function isDeleted(error: unknown): boolean {
  return error instanceof UmbraePdsError && error.error === 'SpaceDeleted'
}

function ownProfileSpace(did: string): SpaceRef {
  const space = profileSpace(did)
  if (!space.ok) {
    throw new ProfileScopeError(t`That account can’t have a profile.`)
  }
  return space.value
}

/** At most this many pages of members read to repair a profile space. */
const MEMBER_PAGES = 10

async function profileSpaceMembers(
  pds: Client,
  space: SpaceRef,
): Promise<string[]> {
  const found: string[] = []
  let cursor: string | undefined
  for (let page = 0; page < MEMBER_PAGES; page++) {
    const out = await listSpaceMembers(pds, {
      space: space.toString(),
      limit: 100,
      ...(cursor ? {cursor} : {}),
    })
    for (const m of out.members ?? []) {
      if (typeof m.did === 'string') found.push(m.did)
    }
    cursor = out.cursor
    if (!cursor) break
  }
  return found
}

/** Whether you have a profile space, and whether it's sound. */
export async function checkProfileSpace(
  pds: Client,
  did: string,
): Promise<ProfileSpaceState> {
  const space = ownProfileSpace(did)
  let reason: Misconfigured | undefined
  try {
    reason = checkPolicy(space, await getGroupPolicy(pds, space))
  } catch (error) {
    if (isDeleted(error)) return {kind: 'deleted'}
    if (isNotFound(error)) return {kind: 'none'}
    if (error instanceof UmbraeMisconfiguredError) {
      reason = error.reason
    } else {
      throw error
    }
  }
  const members = await profileSpaceMembers(pds, space)
  if (reason) return {kind: 'broken', space, reason, members}
  if (members.length) {
    return {kind: 'broken', space, reason: 'HasMembers', members}
  }
  return {kind: 'sound', space}
}

/**
 * Your profile space, or undefined when it has none (or it was deleted).
 * Throws `UmbraeMisconfiguredError` if it's broken.
 */
export async function getProfileSpace(
  pds: Client,
  did: string,
): Promise<SpaceRef | undefined> {
  const state = await checkProfileSpace(pds, did)
  if (state.kind === 'broken') {
    throw new UmbraeMisconfiguredError(
      state.reason === 'HasMembers' ? 'WrongPolicy' : state.reason,
    )
  }
  return state.kind === 'sound' ? state.space : undefined
}

/**
 * Repair your profile space: take every member off, then hand it to the
 * serving app again. A wrong policy can't be changed in place: that throws
 * `UmbraeMisconfiguredError`. Returns the state after.
 */
export async function repairProfileSpace(
  pds: Client,
  did: string,
): Promise<ProfileSpaceState> {
  const state = await checkProfileSpace(pds, did)
  if (state.kind !== 'broken') return state
  if (state.reason !== 'HasMembers') {
    throw new UmbraeMisconfiguredError(state.reason)
  }
  await removeSpaceMembers(pds, state.space.toString(), state.members)
  handToPrism(pds, state.space.toString())
  return checkProfileSpace(pds, did)
}

/**
 * Your profile space, made on first use with the group policy and never
 * any members (a broken one is repaired).
 */
export async function ensureProfileSpace(
  pds: Client,
  did: string,
): Promise<SpaceRef> {
  let state = await checkProfileSpace(pds, did)
  if (state.kind === 'broken') state = await repairProfileSpace(pds, did)
  if (state.kind === 'sound') return state.space
  if (state.kind === 'broken') {
    throw new UmbraeMisconfiguredError(
      state.reason === 'HasMembers' ? 'WrongPolicy' : state.reason,
    )
  }
  const space = ownProfileSpace(did)
  await createSpace(pds, {
    spaceType: SPACE_TYPE,
    skey: space.skey,
    policy: policyToObject(groupPolicy()),
  })
  return space
}

/**
 * Hand the serving app a fresh delegation for your profile space, and for
 * the followers space and groups `audiences` lists, so it re-syncs.
 * Community apps get theirs through `registerProfile`
 * (`registerWithCommunities`).
 */
function redelegate(pds: Client, did: string, audiences: Audience[]) {
  handToPrism(pds, ownProfileSpace(did).toString())
  for (const audience of audiences) {
    if (audience.kind === 'followers') {
      const followers = followersSpace(did)
      if (followers.ok) handToPrism(pds, followers.value.toString())
    } else if (audience.kind === 'group') {
      handToPrism(pds, audience.space)
    }
  }
}

/** The record in your profile space, or undefined. */
async function readProfileRecord(
  pds: Client,
  did: string,
): Promise<Record<string, unknown> | undefined> {
  try {
    const out = await getSpaceRecord(pds, {
      space: ownProfileSpace(did).toString(),
      repo: did,
      collection: PROFILE,
      rkey: SELF_RKEY,
    })
    return out.value ?? undefined
  } catch (error) {
    if (isNotFound(error) || isDeleted(error)) return undefined
    throw error
  }
}

/** An audience as the record stores it. Throws `ProfileScopeError`. */
export function audienceRecord(
  did: string,
  audience: Audience,
): Record<string, unknown> {
  switch (audience.kind) {
    case 'followers':
      return {$type: AUDIENCE_FOLLOWERS}
    case 'everyone':
      return {$type: AUDIENCE_EVERYONE}
    case 'private':
      return {$type: AUDIENCE_PRIVATE}
    case 'group':
      return {
        $type: AUDIENCE_GROUP,
        space: profileScopeSpace(did, audience).toString(),
      }
    case 'community': {
      let community: CommunityRef
      try {
        community = communityRef(audience.community.app, audience.community.key)
      } catch {
        throw new ProfileScopeError(t`That audience can’t have a profile.`)
      }
      return {$type: AUDIENCE_COMMUNITY, community}
    }
  }
}

function communitiesIn(audiences: Audience[]): CommunityRef[] {
  const out: CommunityRef[] = []
  for (const a of audiences) {
    if (a.kind !== 'community') continue
    if (!out.some(c => sameCommunity(c, a.community))) out.push(a.community)
  }
  return out
}

/**
 * Add an app (by its OAuth client ID) to your profile space's allowed
 * apps, when the policy limits them and it isn't there; nothing otherwise.
 */
export async function addAllowedApp(
  pds: Client,
  did: string,
  clientId: string,
) {
  let policy: Policy
  try {
    policy = await getGroupPolicy(pds, ownProfileSpace(did))
  } catch (error) {
    if (isNotFound(error)) return
    throw error
  }
  if (policy.kind !== 'member' || !policy.allowedApps) return
  if (policy.allowedApps.includes(clientId)) return
  await updateSpace(pds, {
    space: ownProfileSpace(did).toString(),
    policy: policyToObject({
      ...policy,
      allowedApps: [...policy.allowedApps, clientId],
    }),
  })
}

/**
 * After a write to your profile space, hand each community app named in
 * the audiences before or after it a fresh delegation (`registerProfile`),
 * so an app whose community was just dropped, or whose profile was
 * deleted, learns it too. When your profile space's policy limits which
 * apps read it (`allowedApps`, set by another client), each community app
 * named after the write is added to it first, by its `appClientId`.
 * Returns the communities whose app couldn't be told; never throws.
 */
async function registerWithCommunities(
  pds: Client,
  did: string,
  before: Audience[],
  after: Audience[],
): Promise<CommunityRef[]> {
  const failed: CommunityRef[] = []
  const shownTo = communitiesIn(after)
  let allowed: Policy | undefined
  if (shownTo.length) {
    try {
      allowed = await getGroupPolicy(pds, ownProfileSpace(did))
    } catch {
      allowed = undefined
    }
  }
  for (const community of communitiesIn([...before, ...after])) {
    try {
      if (
        allowed?.kind === 'member' &&
        allowed.allowedApps &&
        shownTo.some(c => sameCommunity(c, community))
      ) {
        const {appClientId} = await getCommunity(pds, community)
        if (!allowed.allowedApps.includes(appClientId)) {
          allowed = {
            ...allowed,
            allowedApps: [...allowed.allowedApps, appClientId],
          }
          await updateSpace(pds, {
            space: ownProfileSpace(did).toString(),
            policy: policyToObject(allowed),
          })
        }
      }
      const token = await getDelegationToken(
        pds,
        ownProfileSpace(did).toString(),
      )
      await registerCommunityProfile(pds, community, token)
    } catch {
      failed.push(community)
    }
  }
  return failed
}

/** The audience entries of a stored record this version doesn't know. */
function unknownAudiences(record: Record<string, unknown> | undefined) {
  const listed = record?.audiences
  if (!Array.isArray(listed)) return []
  return listed.filter(entry => {
    const type = (entry as {$type?: unknown} | null)?.$type
    return typeof type === 'string' && !KNOWN_AUDIENCES.has(type)
  }) as Record<string, unknown>[]
}

/** The audiences a stored record lists, checked; [] if they can't be read. */
function storedAudiences(
  did: string,
  record: Record<string, unknown>,
): Audience[] {
  const uri = ownProfileSpace(did).record(did, PROFILE, SELF_RKEY)
  if (!uri.ok) return []
  try {
    const read = validateRecord(uri.value, record)
    if (read?.kind !== 'profile') return []
    return (read.profile.audiences ?? []).map((a): Audience => {
      switch (a.kind) {
        case 'group':
          return {kind: 'group', space: a.space.toString()}
        case 'community':
          return {kind: 'community', community: a.community}
        default:
          return {kind: a.kind}
      }
    })
  } catch {
    return []
  }
}

/**
 * Your legacy copies: followers, everyone and your own groups. A
 * community copy from v0.7 is never shown, and isn't looked for (v0.8.0).
 */
function ownCopies(pds: Client, did: string): Promise<ProfileCopy[]> {
  return readOwnProfileScopes(pds, did)
}

function changedAt(record: Record<string, unknown>): string {
  const at = record.updatedAt ?? record.createdAt
  return typeof at === 'string' ? at : ''
}

/** A value as canonical JSON: object keys sorted, at every depth. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

/** A copy's content: every field but `createdAt` and `updatedAt`. */
function content(record: Record<string, unknown>): string {
  const {createdAt: _c, updatedAt: _u, ...rest} = record
  return canonical(rest)
}

/**
 * The move from copies: the newest copy's content, the audiences whose
 * copy has the same content, and the rest, dropped. Nothing is taken from
 * a copy that differs. Undefined for no copies.
 */
export function migrationFromCopies(copies: ProfileCopy[]):
  | {
      record: Record<string, unknown>
      audiences: Audience[]
      droppedAudiences: Audience[]
    }
  | undefined {
  if (!copies.length) return undefined
  const newest = [...copies].sort((a, b) =>
    changedAt(b.record).localeCompare(changedAt(a.record)),
  )[0]
  const same = content(newest.record)
  const audiences: Audience[] = []
  const dropped: Audience[] = []
  const seen = new Set<string>()
  for (const copy of copies) {
    const key = profileScopeKey(copy.scope)
    if (seen.has(key)) continue
    seen.add(key)
    if (content(copy.record) === same) audiences.push(copy.scope)
    else dropped.push(copy.scope)
  }
  return {record: {...newest.record}, audiences, droppedAudiences: dropped}
}

/**
 * Your hidden profile, to edit: the record in your profile space; or, when
 * you've never had a profile space, your legacy copies as the move would
 * take them (`migrationFromCopies`). Undefined when there's neither, or
 * your profile space has no record.
 */
export async function readOwnProfile(
  pds: Client,
  did: string,
): Promise<OwnProfile | undefined> {
  const stored = await readProfileRecord(pds, did)
  if (stored) {
    const {audiences: _audiences, ...record} = stored
    return {
      record,
      audiences: storedAudiences(did, stored),
      fromCopies: false,
      droppedAudiences: [],
    }
  }
  // Once there's a profile space (or was), the copies don't count.
  const state = await checkProfileSpace(pds, did)
  if (state.kind !== 'none') return undefined
  const moved = migrationFromCopies(await ownCopies(pds, did))
  return moved && {...moved, fromCopies: true}
}

/**
 * Save your hidden profile, shown to `audiences` (`[]`: you alone), and
 * hand it to the serving app and to each community app named before or
 * after (`registerProfile`). The stored record is edited: fields and
 * audience entries this version doesn't know are kept. Everything is
 * checked before anything is written (throws `Invalid` or
 * `ProfileScopeError`). Your profile space is made if needed (or repaired),
 * and your followers space when followers are listed.
 *
 * With no profile space yet, this is the move from copies: the record
 * keeps the oldest copy's `createdAt`, and no copy is deleted. Returns the
 * audiences a copy was shown to that this save doesn't list, so you can
 * add them back; then `deleteLegacyCopies` once you confirm. Also returns
 * the communities whose app couldn't be told (`unregistered`; the profile
 * is saved, and the next save tells them).
 */
export async function saveOwnProfile(
  pds: Client,
  did: string,
  input: HiddenProfileInput,
  audiences: Audience[],
  {now = () => new Date().toISOString()}: {now?: () => string} = {},
): Promise<{noLongerShown: Audience[]; unregistered: CommunityRef[]}> {
  const at = now()
  const space = ownProfileSpace(did)
  const existing = await readProfileRecord(pds, did)
  const moving =
    !existing && (await checkProfileSpace(pds, did)).kind === 'none'
  const copies = moving ? await ownCopies(pds, did) : []
  const oldest = copies
    .map(c => c.record.createdAt)
    .filter((c): c is string => typeof c === 'string')
    .sort()[0]
  const createdAt =
    typeof existing?.createdAt === 'string'
      ? existing.createdAt
      : (oldest ?? at)
  const wire = [
    ...audiences.map(a => audienceRecord(did, a)),
    ...unknownAudiences(existing),
  ]
  const kept = Object.fromEntries(
    Object.entries(existing ?? {}).filter(([k]) => !EDITED_FIELDS.includes(k)),
  )
  const record = {
    ...kept,
    ...hiddenProfileRecord(did, input, createdAt, space, at, wire),
  }
  // Checked as readers check it, kept fields too, before anything's written.
  const uri = space.record(did, PROFILE, SELF_RKEY)
  if (!uri.ok) throw new ProfileScopeError(t`That profile can’t be saved.`)
  validateRecord(uri.value, record)
  if (audiences.some(a => a.kind === 'followers')) {
    await ensureFollowersGroup(pds, did)
  }
  await ensureProfileSpace(pds, did)
  await putSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: PROFILE,
    rkey: SELF_RKEY,
    record,
  })
  redelegate(pds, did, audiences)
  const unregistered = await registerWithCommunities(
    pds,
    did,
    existing ? storedAudiences(did, existing) : [],
    audiences,
  )
  const listed = new Set(audiences.map(profileScopeKey))
  const noLongerShown: Audience[] = []
  for (const copy of copies) {
    const key = profileScopeKey(copy.scope)
    if (listed.has(key)) continue
    listed.add(key)
    noLongerShown.push(copy.scope)
  }
  return {noLongerShown, unregistered}
}

/** Your legacy copies still on your PDS, by audience. */
export async function listLegacyCopies(
  pds: Client,
  did: string,
): Promise<Audience[]> {
  return (await ownCopies(pds, did)).map(c => c.scope)
}

/** Delete attempts before `deleteLegacyCopies` gives up for now. */
const DELETE_ATTEMPTS = 3

/**
 * Delete every legacy copy, once you've confirmed the move: read them
 * again and delete what's left, up to `attempts` times. Returns the
 * audiences whose copy is still there (call again to retry).
 */
export async function deleteLegacyCopies(
  pds: Client,
  did: string,
  {attempts = DELETE_ATTEMPTS}: {attempts?: number} = {},
): Promise<{left: Audience[]}> {
  let left = await ownCopies(pds, did)
  for (let i = 0; i < attempts && left.length; i++) {
    for (const copy of left) {
      try {
        await deleteSpaceRecord(pds, {
          space: profileScopeSpace(did, copy.scope).toString(),
          repo: did,
          collection: PROFILE,
          rkey: SELF_RKEY,
        })
      } catch {
        // Read again and tried on the next pass.
      }
    }
    left = await ownCopies(pds, did)
  }
  return {left: left.map(c => c.scope)}
}

/**
 * Turn your hidden profile off: delete the record in your profile space
 * (the space stays, so the copies stay ignored), hand the space to the
 * serving app and the community apps it listed so they drop it, and
 * delete any legacy copies left. Returns the audiences whose copy couldn't
 * be deleted, and the communities whose app couldn't be told.
 */
export async function deleteOwnProfile(
  pds: Client,
  did: string,
): Promise<{left: Audience[]; unregistered: CommunityRef[]}> {
  const existing = await readProfileRecord(pds, did)
  let unregistered: CommunityRef[] = []
  try {
    await deleteSpaceRecord(pds, {
      space: ownProfileSpace(did).toString(),
      repo: did,
      collection: PROFILE,
      rkey: SELF_RKEY,
    })
    redelegate(pds, did, [])
    unregistered = await registerWithCommunities(
      pds,
      did,
      existing ? storedAudiences(did, existing) : [],
      [],
    )
  } catch (error) {
    if (!isNotFound(error) && !isDeleted(error)) throw error
  }
  return {...(await deleteLegacyCopies(pds, did)), unregistered}
}

/**
 * An image of your own hidden profile (avatar, banner or link icon), read
 * with your own session from your profile space and checked against its
 * CID, as a URL held in memory. Throws `ProfileScopeError` on a mismatch.
 */
export async function getOwnProfileImage(
  pds: Client,
  did: string,
  cid: string,
): Promise<string> {
  const {bytes, type} = await getSpaceBlob(pds, {
    space: ownProfileSpace(did).toString(),
    repo: did,
    cid,
  })
  if (!bytesMatchCid(bytes, cid)) {
    throw new ProfileScopeError(t`That image didn’t match its address.`)
  }
  return toImageUrl(bytes, type)
}

/**
 * The steps after any write to your profile space (v0.10.4): a fresh
 * delegation to the serving app for the space and the audiences it lists,
 * and `registerProfile` at each community app named. Returns the
 * communities whose app couldn't be told.
 */
async function afterProfileSpaceWrite(
  pds: Client,
  did: string,
): Promise<CommunityRef[]> {
  const record = await readProfileRecord(pds, did)
  const audiences = record ? storedAudiences(did, record) : []
  redelegate(pds, did, audiences)
  return registerWithCommunities(pds, did, audiences, audiences)
}

/**
 * Pin a post to your hidden profile, or with null unpin it (v0.10.3); and
 * set its self-labels, or with null clear them. Left out, each stays.
 * A pin is a public post, one of your hidden posts in your own spaces, or
 * one of your Private account's posts; readers show it only to viewers who
 * may see that post. Pinning a group's post shows that group's key to every
 * app that reads the profile, as its audiences do: say so before pinning
 * one. Throws `ProfileScopeError` without a profile, or for a pin that
 * isn't allowed.
 */
export async function updateOwnProfileExtras(
  pds: Client,
  did: string,
  {
    pinnedPost,
    labels,
  }: {
    pinnedPost?: {uri: string; cid: string} | null
    labels?: string[] | null
  },
): Promise<{unregistered: CommunityRef[]}> {
  const existing = await readProfileRecord(pds, did)
  if (!existing) {
    throw new ProfileScopeError(t`Make your Umbrae profile first.`)
  }
  const record: Record<string, unknown> = {...existing}
  if (pinnedPost === null) delete record.pinnedPost
  else if (pinnedPost) {
    record.pinnedPost = {uri: pinnedPost.uri, cid: pinnedPost.cid}
  }
  if (labels === null || labels?.length === 0) delete record.labels
  else if (labels) {
    record.labels = {
      $type: SELF_LABELS,
      values: labels.map(val => ({val})),
    }
  }
  const uri = ownProfileSpace(did).record(did, PROFILE, SELF_RKEY)
  if (!uri.ok) throw new ProfileScopeError(t`That profile can’t be saved.`)
  try {
    validateRecord(uri.value, record)
  } catch {
    throw new ProfileScopeError(t`That post can’t be pinned.`)
  }
  await putSpaceRecord(pds, {
    space: ownProfileSpace(did).toString(),
    repo: did,
    collection: PROFILE,
    rkey: SELF_RKEY,
    record,
  })
  return {unregistered: await afterProfileSpaceWrite(pds, did)}
}

/** Your hidden status as your PDS has it, checked, or undefined. */
export async function readOwnStatus(
  pds: Client,
  did: string,
): Promise<Status | undefined> {
  const space = ownProfileSpace(did)
  let value: Record<string, unknown> | undefined
  try {
    value =
      (
        await getSpaceRecord(pds, {
          space: space.toString(),
          repo: did,
          collection: BSKY_STATUS,
          rkey: SELF_RKEY,
        })
      ).value ?? undefined
  } catch (error) {
    if (isNotFound(error) || isDeleted(error)) return undefined
    throw error
  }
  const uri = space.record(did, BSKY_STATUS, SELF_RKEY)
  if (!value || !uri.ok) return undefined
  try {
    const read = validateRecord(uri.value, value)
    return read?.kind === 'status' ? read.status : undefined
  } catch {
    return undefined
  }
}

/**
 * Set your hidden status (v0.10.4): live, for `durationMinutes` (or the
 * reader's own limit without one), with an https link and its card. It
 * shows exactly where your profile does. Your profile space is made if it
 * isn't yet. Throws `ProfileScopeError` for a status Umbrae refuses.
 */
export async function setOwnStatus(
  pds: Client,
  did: string,
  {
    durationMinutes,
    link,
  }: {
    durationMinutes?: number
    link?: {uri: string; title?: string; description?: string; thumb?: BlobRef}
  } = {},
): Promise<{unregistered: CommunityRef[]}> {
  const record: Record<string, unknown> = {
    $type: BSKY_STATUS,
    status: STATUS_LIVE,
    ...(durationMinutes !== undefined ? {durationMinutes} : {}),
    ...(link
      ? {
          embed: {
            $type: 'app.bsky.embed.external',
            external: {
              uri: link.uri,
              title: link.title ?? '',
              description: link.description ?? '',
              ...(link.thumb
                ? {
                    thumb: {
                      $type: 'blob',
                      ref: {$link: link.thumb.cid},
                      mimeType: link.thumb.mimeType,
                      size: link.thumb.size,
                    },
                  }
                : {}),
            },
          },
        }
      : {}),
    createdAt: new Date().toISOString(),
  }
  const space = ownProfileSpace(did)
  const uri = space.record(did, BSKY_STATUS, SELF_RKEY)
  if (!uri.ok) throw new ProfileScopeError(t`That status can’t be set.`)
  try {
    validateRecord(uri.value, record)
  } catch {
    throw new ProfileScopeError(t`That status can’t be set.`)
  }
  await ensureProfileSpace(pds, did)
  await putSpaceRecord(pds, {
    space: space.toString(),
    repo: did,
    collection: BSKY_STATUS,
    rkey: SELF_RKEY,
    record,
  })
  return {unregistered: await afterProfileSpaceWrite(pds, did)}
}

/** Clear your hidden status. Nothing if there's none. */
export async function clearOwnStatus(
  pds: Client,
  did: string,
): Promise<{unregistered: CommunityRef[]}> {
  try {
    await deleteSpaceRecord(pds, {
      space: ownProfileSpace(did).toString(),
      repo: did,
      collection: BSKY_STATUS,
      rkey: SELF_RKEY,
    })
  } catch (error) {
    if (isNotFound(error) || isDeleted(error)) return {unregistered: []}
    throw error
  }
  return {unregistered: await afterProfileSpaceWrite(pds, did)}
}
