/*
 * Reading someone's hidden profile through your serving app (Umbrae
 * v0.7.4): `tools.umbrae.actor.getProfile {actor}` and
 * `tools.umbrae.actor.getProfileBlob {actor, cid}`, at the app's
 * `#umbrae_app` service, called through your PDS with `atproto-proxy` and
 * service auth, as `tools.umbrae.community.*` is.
 *
 * - The app answers only for profiles whose owner delegates to it, and
 *   never returns the audience list to anyone but the owner.
 * - `ProfileNotFound` is the same answer for no profile, not allowed and
 *   not held, so all three read as "no profile" here. `BlobNotFound` is for
 *   a blob, on the same terms.
 * - A blob's bytes are checked against its CID.
 * - v0.10.4: the answer may carry the owner's live `status` beside the
 *   profile, and `getProfileBlob` serves its thumbnail while it shows. The
 *   record's self-labels are read; its pinned post isn't, since only
 *   `getProfiles` checks the viewer may see it.
 *
 * Your own profile you read directly (`own-profile.ts`).
 */

import {type Client} from '@atproto/lex'

import {bytesMatchCid} from './blob-check'
import {pdsQuery, pdsQueryBytes, UmbraePdsError} from './pds'
import {
  type HiddenProfile,
  pronounDisplayMode,
  readHiddenStatus,
  readPronounSets,
  showableHiddenLinks,
} from './profile'
import {servingManagingApp} from './profile-scopes'
import {blobCid, toImageUrl} from './read'
import {isValidDid} from './rules/uri'
import {selfLabels} from './rules/validate'

export const ACTOR_METHODS = {
  getProfile: 'tools.umbrae.actor.getProfile',
  getProfileBlob: 'tools.umbrae.actor.getProfileBlob',
} as const

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof UmbraePdsError &&
    (error.error === 'ProfileNotFound' || error.error === 'BlobNotFound')
  )
}

/** A served profile record as a `HiddenProfile`: images as bare CIDs. */
export function servedProfile(
  did: string,
  record: Record<string, unknown>,
): HiddenProfile {
  const links = Array.isArray(record.links)
    ? record.links.map(l => {
        const link = (l ?? {}) as Record<string, unknown>
        const icon = blobCid(link.icon)
        return {...link, ...(icon ? {icon} : {icon: undefined})}
      })
    : undefined
  const website = str(record.website)
  return {
    did,
    displayName: str(record.displayName),
    description: str(record.description),
    pronouns: str(record.pronouns),
    pronounSets: readPronounSets(record.pronounSets),
    pronounDisplayMode:
      record.pronounDisplayMode === undefined
        ? undefined
        : pronounDisplayMode(record.pronounDisplayMode),
    website: website?.startsWith('https://') ? website : undefined,
    links: links === undefined ? undefined : showableHiddenLinks(links),
    avatar: blobCid(record.avatar),
    avatarAlt: str(record.avatarAlt),
    banner: blobCid(record.banner),
    bannerAlt: str(record.bannerAlt),
    updatedAt: str(record.updatedAt),
    ...(labelsOf(record.labels) ? {labels: labelsOf(record.labels)} : {}),
  }
}

function labelsOf(v: unknown): string[] | undefined {
  try {
    const values = selfLabels(v)
    return values.length ? values : undefined
  } catch {
    return undefined
  }
}

async function appFor(app: string | undefined): Promise<string | undefined> {
  return app ?? (await servingManagingApp())
}

/**
 * `actor`'s hidden profile, as your serving app shows it to you; undefined
 * for none, one you may not see, or one the app doesn't hold (or no serving
 * app). `app`: the app's `did#serviceId`, else the serving app's.
 */
export async function getActorHiddenProfile(
  pds: Client,
  actor: string,
  {app}: {app?: string} = {},
): Promise<HiddenProfile | undefined> {
  if (!isValidDid(actor)) return undefined
  const proxy = await appFor(app)
  if (!proxy) return undefined
  try {
    const out = await pdsQuery<{
      did?: unknown
      profile?: unknown
      status?: unknown
    }>(pds, ACTOR_METHODS.getProfile, {actor}, {proxy})
    if (out.did !== actor || !out.profile || typeof out.profile !== 'object') {
      return undefined
    }
    const profile = servedProfile(actor, out.profile as Record<string, unknown>)
    const status = readHiddenStatus(out.status)
    return status ? {...profile, status} : profile
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

/**
 * An image of `actor`'s hidden profile through your serving app, checked
 * against its CID, as a URL held in memory; undefined when it isn't served
 * to you, or the bytes don't match.
 */
export async function getActorHiddenProfileImage(
  pds: Client,
  actor: string,
  cid: string,
  {app}: {app?: string} = {},
): Promise<string | undefined> {
  if (!isValidDid(actor)) return undefined
  const proxy = await appFor(app)
  if (!proxy) return undefined
  try {
    const {bytes, type} = await pdsQueryBytes(
      pds,
      ACTOR_METHODS.getProfileBlob,
      {actor, cid},
      {proxy},
    )
    return bytesMatchCid(bytes, cid) ? toImageUrl(bytes, type) : undefined
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}
