/*
 * One hidden profile per audience (Umbrae v0.7.0), now legacy: v0.7.3's one
 * profile (`own-profile.ts`) replaces it. A `tools.umbrae.profile` at
 * `self` in each audience space you chose.
 *
 * | Scope     | Space                                   | Written by                |
 * |-----------|-----------------------------------------|---------------------------|
 * | followers | your followers space                    | you, its authority        |
 * | a group   | the group's space                       | you, its owner            |
 * | everyone  | your everyone space (a managedspace)    | you, its authority        |
 *
 * Never in Only me, which nobody else reads. A viewer sees the narrowest
 * copy they may see (group, then followers, then everyone; ties to the
 * latest `updatedAt`), which the serving app picks. A community copy from
 * v0.7 is never shown (v0.8.0); a community is an audience of the one
 * profile only, by its ref.
 *
 * Saving writes the same content to each scope that's on and deletes the
 * copy in each scope turned off. The everyone space is made on first use
 * with a published managedspace policy naming its managing app: the one
 * passed in, or the serving app's `#umbrae_app` service when its DID
 * document lists one (prism: `did:web:prism.nearhorizon.app#umbrae_app`).
 * It isn't assumed: until the document lists it, "everyone" is refused.
 */

import {type Client} from '@atproto/lex'
import {t} from '@lingui/core/macro'

import {fetchDidWebDocument, findService} from '#/horizon/routing/did-web'
import {PRISM_DID} from '#/horizon/routing/prism'
import {ensureFollowersGroup, getFollowersGroup} from './followers'
import {getGroupPolicy, listOwnGroups, UmbraeMisconfiguredError} from './groups'
import {UmbraePdsError} from './pds'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {
  type HiddenProfileAudience,
  type HiddenProfileInput,
  hiddenProfileRecord,
  readProfileAudience,
} from './profile'
import {
  createSpace,
  deleteSpaceRecord,
  getSpaceRecord,
  putSpaceRecord,
} from './protocol'
import {type CommunityRef} from './rules/community-key'
import {PROFILE, SELF_RKEY, SPACE_TYPE} from './rules/lexicons'
import {
  checkPolicy,
  everyoneSpace,
  followersSpace,
  isDidServiceRef,
  isEveryoneSpace,
  isFollowersSpace,
  isOnlyMe,
  managedPolicy,
  policyToObject,
} from './rules/space'
import {isValidTid, SpaceRef} from './rules/uri'

/** The service id and type a managing app publishes in its DID document. */
export const MANAGING_APP_ID = '#umbrae_app'
export const MANAGING_APP_TYPE = 'UmbraeManagingApp'

/**
 * `did`'s managing-app ref (`did#umbrae_app`) when its DID document lists
 * that service, else undefined. Only `did:web` is read.
 */
export async function resolveManagingApp(
  did: string,
  fetchDoc: typeof fetchDidWebDocument = fetchDidWebDocument,
): Promise<string | undefined> {
  const doc = await fetchDoc(did)
  return findService(doc, MANAGING_APP_ID, MANAGING_APP_TYPE)
    ? `${did}${MANAGING_APP_ID}`
    : undefined
}

let servingApp: Promise<string | undefined> | undefined

/**
 * The serving app's managing-app ref, for your everyone space: looked up
 * once, and again after a miss.
 */
export function servingManagingApp(): Promise<string | undefined> {
  const held = servingApp
  if (held) return held
  const next = resolveManagingApp(PRISM_DID).then(ref => {
    if (!ref) servingApp = undefined
    return ref
  })
  servingApp = next
  return next
}

export function resetServingManagingApp() {
  servingApp = undefined
}

/** Where a copy of your hidden profile lives. */
export type ProfileScope =
  | {kind: 'followers'}
  /** One of your own groups, by its space URI. */
  | {kind: 'group'; space: string}
  /**
   * A community you're a member of, by its ref: an audience of the one
   * profile only (v0.8.0); it has no copy.
   */
  | {kind: 'community'; community: CommunityRef}
  | {kind: 'everyone'}
  /**
   * Whoever passes your private-account rules (v0.8.1): an audience of the
   * one profile only; it has no copy.
   */
  | {kind: 'private'}

/** A profile scope that can't be used; carries a message. */
export class ProfileScopeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProfileScopeError'
  }
}

/** A stable key for a scope, for sets and maps. */
export function profileScopeKey(scope: ProfileScope): string {
  if (scope.kind === 'group') return `group ${scope.space}`
  if (scope.kind === 'community') {
    return `community ${scope.community.app} ${scope.community.key}`
  }
  return scope.kind
}

/**
 * The space a scope's copy lives in. Throws `ProfileScopeError`, also for a
 * community, which has no copy.
 */
export function profileScopeSpace(did: string, scope: ProfileScope): SpaceRef {
  const bad = () =>
    new ProfileScopeError(t`That audience can’t have a profile.`)
  if (scope.kind === 'followers') {
    const space = followersSpace(did)
    if (!space.ok) throw bad()
    return space.value
  }
  if (scope.kind === 'everyone') {
    const space = everyoneSpace(did)
    if (!space.ok) throw bad()
    return space.value
  }
  if (scope.kind === 'community' || scope.kind === 'private') throw bad()
  const parsed = SpaceRef.parse(scope.space)
  if (!parsed.ok) throw bad()
  const space = parsed.value
  // A group's copy is its owner's: only your own groups.
  if (
    space.spaceType !== SPACE_TYPE ||
    space.authority !== did ||
    !isValidTid(space.skey)
  ) {
    throw bad()
  }
  return space
}

/** The scope a space is, for `did`'s copy; undefined for one with none. */
export function profileScopeOf(
  did: string,
  space: SpaceRef,
): ProfileScope | undefined {
  if (space.spaceType !== SPACE_TYPE || isOnlyMe(space)) return undefined
  if (space.authority !== did) return undefined
  if (isFollowersSpace(space)) return {kind: 'followers'}
  if (isEveryoneSpace(space)) return {kind: 'everyone'}
  if (isValidTid(space.skey)) return {kind: 'group', space: space.toString()}
  return undefined
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'SpaceNotFound' ||
      error.error === 'RecordNotFound' ||
      error.status === 404)
  )
}

/**
 * Your everyone space, or undefined when it has none yet. Throws
 * `UmbraeMisconfiguredError` if one exists with the wrong policy.
 */
export async function getEveryoneSpace(
  pds: Client,
  did: string,
): Promise<SpaceRef | undefined> {
  const space = profileScopeSpace(did, {kind: 'everyone'})
  try {
    const reason = checkPolicy(space, await getGroupPolicy(pds, space))
    if (reason) throw new UmbraeMisconfiguredError(reason)
    return space
  } catch (error) {
    if (isNotFound(error)) return undefined
    throw error
  }
}

/**
 * Your everyone space, made on first use: a managedspace with its policy
 * published, naming `managingApp` (`did#serviceId`), which answers read for
 * any admitted account and write for you. No members are written.
 */
export async function ensureEveryoneSpace(
  pds: Client,
  did: string,
  app?: string,
): Promise<SpaceRef> {
  const existing = await getEveryoneSpace(pds, did)
  if (existing) return existing
  const managingApp = app ?? (await servingManagingApp())
  if (!managingApp || !isDidServiceRef(managingApp)) {
    throw new ProfileScopeError(
      t`Profiles for everyone with Umbrae aren’t available yet.`,
    )
  }
  const space = profileScopeSpace(did, {kind: 'everyone'})
  await createSpace(pds, {
    spaceType: SPACE_TYPE,
    skey: space.skey,
    policy: policyToObject(managedPolicy(managingApp)),
  })
  return space
}

/** Your copy in one space, as your PDS has it, or undefined. */
async function readCopy(
  pds: Client,
  did: string,
  space: SpaceRef,
): Promise<Record<string, unknown> | undefined> {
  try {
    const out = await getSpaceRecord(pds, {
      space: space.toString(),
      repo: did,
      collection: PROFILE,
      rkey: SELF_RKEY,
    })
    return out.value ?? undefined
  } catch (error) {
    if (isNotFound(error)) return undefined
    throw error
  }
}

export type ProfileCopy = {scope: ProfileScope; record: Record<string, unknown>}

/**
 * The scopes you've written a copy in: followers, everyone and each of
 * your own groups. A scope that can't be read is left out.
 */
export async function readOwnProfileScopes(
  pds: Client,
  did: string,
): Promise<ProfileCopy[]> {
  const groups = await listOwnGroups(pds, did).catch(() => [])
  const scopes: ProfileScope[] = [
    {kind: 'followers'},
    ...groups.map(g => ({kind: 'group' as const, space: g.space.toString()})),
    {kind: 'everyone'},
  ]
  const found = await Promise.all(
    scopes.map(async scope => {
      try {
        const space = profileScopeSpace(did, scope)
        const record = await readCopy(pds, did, space)
        return record ? {scope, record} : undefined
      } catch {
        return undefined
      }
    }),
  )
  return found.filter((c): c is ProfileCopy => c !== undefined)
}

/**
 * Save the same profile to every scope in `on`, and delete the copy in
 * every scope in `off`. Each copy keeps its own `createdAt` and gets
 * `updatedAt` now. Every record is built and checked before anything is
 * written (throws `Invalid` or `ProfileScopeError`). The followers space
 * and the everyone space are made if needed (the latter needs
 * `managingApp`); a group must already exist. A community has no copy.
 */
export async function saveHiddenProfileScopes(
  pds: Client,
  did: string,
  input: HiddenProfileInput,
  {on, off = []}: {on: ProfileScope[]; off?: ProfileScope[]},
  {
    now = () => new Date().toISOString(),
    managingApp: app,
  }: {now?: () => string; managingApp?: string} = {},
): Promise<void> {
  const onKeys = new Set(on.map(profileScopeKey))
  if (off.some(scope => onKeys.has(profileScopeKey(scope)))) {
    throw new ProfileScopeError(t`An audience can’t be both on and off.`)
  }
  const at = now()
  // Check every copy first, so a bad field writes nothing anywhere.
  const planned = on.map(scope => {
    const space = profileScopeSpace(did, scope)
    hiddenProfileRecord(did, input, at, space, at)
    return {scope, space}
  })
  for (const scope of off) profileScopeSpace(did, scope)
  const needsEveryone =
    on.some(s => s.kind === 'everyone') && !(await getEveryoneSpace(pds, did))
  const managingApp = needsEveryone
    ? (app ?? (await servingManagingApp()))
    : app
  if (needsEveryone && (!managingApp || !isDidServiceRef(managingApp))) {
    throw new ProfileScopeError(
      t`Profiles for everyone with Umbrae aren’t available yet.`,
    )
  }

  for (const {scope, space} of planned) {
    if (scope.kind === 'followers') await ensureFollowersGroup(pds, did)
    if (scope.kind === 'everyone') {
      await ensureEveryoneSpace(pds, did, managingApp)
    }
    const existing = await readCopy(pds, did, space)
    const createdAt =
      typeof existing?.createdAt === 'string' ? existing.createdAt : at
    const record = hiddenProfileRecord(did, input, createdAt, space, at)
    await putSpaceRecord(pds, {
      space: space.toString(),
      repo: did,
      collection: PROFILE,
      rkey: SELF_RKEY,
      record,
    })
  }
  for (const scope of off) {
    // A scope whose space was never made has no copy to delete.
    if (scope.kind === 'followers' && !(await getFollowersGroup(pds, did))) {
      continue
    }
    if (scope.kind === 'everyone' && !(await getEveryoneSpace(pds, did))) {
      continue
    }
    const space = profileScopeSpace(did, scope)
    try {
      await deleteSpaceRecord(pds, {
        space: space.toString(),
        repo: did,
        collection: PROFILE,
        rkey: SELF_RKEY,
      })
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
  }
}

/** One of your copies, as the serving app has indexed it. */
export type ServedProfileCopy = {
  audience: HiddenProfileAudience
  /** The scope it is, for `saveHiddenProfileScopes`; undefined if unknown. */
  scope: ProfileScope | undefined
  createdAt: string
  updatedAt?: string
  indexedAt: string
}

/**
 * The copies of your profile the serving app has, every audience included
 * (communities too), owner only. Prefer this to `readOwnProfileScopes` when
 * it's served: it needs no list of communities.
 */
export async function getMyProfileCopies(
  pds: Client,
  did: string,
): Promise<ServedProfileCopy[]> {
  const out = await umbraeCall<{copies?: unknown}>(
    pds,
    UMBRAE_METHODS.getMyProfileCopies,
    {method: 'POST', body: {}},
  )
  if (!Array.isArray(out.copies)) return []
  return out.copies.flatMap(raw => {
    const c = (raw ?? {}) as Record<string, unknown>
    const audience = readProfileAudience(c.audience)
    if (!audience || typeof c.createdAt !== 'string') return []
    // A community audience has no copy, so no scope (v0.8.0).
    const space =
      audience.kind === 'community' || audience.kind === 'private'
        ? undefined
        : SpaceRef.parse(audience.space)
    return [
      {
        audience,
        scope: space?.ok ? profileScopeOf(did, space.value) : undefined,
        createdAt: c.createdAt,
        ...(typeof c.updatedAt === 'string' ? {updatedAt: c.updatedAt} : {}),
        indexedAt: typeof c.indexedAt === 'string' ? c.indexedAt : '',
      },
    ]
  })
}
