/*
 * The hidden profile (Umbrae v0.4.2 §2, fields from v0.6.0): an account's
 * name, bio, pronouns (short form and full sets), website, links, avatar and
 * banner with their alt text, for its approved followers only. One
 * `tools.umbrae.profile` at rkey `self` in the account's followers group.
 *
 * - **Writing** (your own): checked by the same rules readers apply, then
 *   put on your PDS in the followers group (made on first use). Images are
 *   uploaded with the ordinary `uploadBlob` and referenced only from the
 *   hidden record, so they are never served publicly.
 * - **Reading** (anyone's, including yours): prism's `getProfiles`, which
 *   answers only for accounts whose followers the reader is among (or the
 *   reader's own). Someone else's that isn't shown is simply absent: the
 *   answer never tells why. Images come from `getProfileImage` as bytes,
 *   held in memory only.
 */

import {type Client} from '@atproto/lex'

import {
  isInsecureLink,
  isShortenerLink,
  normalizeProfileLinkUrl,
} from '#/features/profileLinks/providers'
import {ensureFollowersGroup, getFollowersGroup} from './followers'
import {UmbraePdsError} from './pds'
import {UMBRAE_METHODS, umbraeCall, umbraeCallBytes} from './prism'
import {getSpaceRecord, putSpaceRecord} from './protocol'
import {blobCid, toImageUrl} from './read'
import {type CommunityRef, readCommunityRef} from './rules/community-key'
import {POST, PROFILE, SELF_RKEY} from './rules/lexicons'
import {statusShows} from './rules/reader'
import {
  isHttps,
  MAX_PROFILE_LINKS,
  MAX_PRONOUN_FORMS,
  MAX_PRONOUN_SETS,
  type Status,
} from './rules/social'
import {type SpaceRef} from './rules/uri'
import {selfLabels, strongRef, validateRecord} from './rules/validate'

/** A hidden profile as prism serves it; images are bare CIDs. */
export type HiddenProfile = {
  did: string
  handle?: string
  displayName?: string
  description?: string
  pronouns?: string
  /** Empty: show no pronouns, not even `pronouns`. */
  pronounSets?: HiddenPronounSet[]
  pronounDisplayMode?: PronounDisplayMode
  website?: string
  /** Shorteners, insecure links and duplicates already dropped. */
  links?: HiddenProfileLink[]
  avatar?: string
  avatarAlt?: string
  banner?: string
  bannerAlt?: string
  /**
   * Which copy this is (v0.7.0): prism shows each viewer the narrowest
   * copy they may see.
   */
  audience?: HiddenProfileAudience
  updatedAt?: string
  /**
   * A pinned post (v0.10.3), only when prism found the viewer may see it:
   * a public post, a hidden post or a Private account's post.
   */
  pinnedPost?: {uri: string; cid: string}
  /** The live status (v0.10.4), only while it shows. */
  status?: HiddenStatus
  /** Self-label values, as on the public profile. */
  labels?: string[]
}

/** A hidden status as a reader shows it. */
export type HiddenStatus = {
  status: string
  /** The link, an https URL. */
  external?: {uri: string; title: string; description: string; thumb?: string}
  durationMinutes?: number
  createdAt: string
}

/** How long a status without a duration shows (prism's default). */
export const STATUS_DEFAULT_MINUTES = 240

/**
 * A served status, checked: a value this version knows, current now, and
 * an https link if any. `thumb` is the thumbnail's CID, fetched with
 * `getHiddenProfileImage` while the status shows.
 */
export function readHiddenStatus(
  v: unknown,
  now: Date = new Date(),
): HiddenStatus | undefined {
  if (!v || typeof v !== 'object') return undefined
  const r = v as Record<string, unknown>
  const status = str(r.status)
  const createdAt = str(r.createdAt)
  if (!status || !createdAt) return undefined
  const durationMinutes =
    typeof r.durationMinutes === 'number' &&
    Number.isInteger(r.durationMinutes) &&
    r.durationMinutes >= 1
      ? r.durationMinutes
      : undefined
  const read: Status = {
    status,
    external: undefined,
    thumb: undefined,
    durationMinutes,
    createdAt,
  }
  if (!statusShows(read, now, STATUS_DEFAULT_MINUTES)) return undefined
  const embed = (r.embed ?? {}) as {
    $type?: unknown
    external?: {
      uri?: unknown
      title?: unknown
      description?: unknown
      thumb?: unknown
    }
  }
  const x =
    embed.$type === 'app.bsky.embed.external' ? embed.external : undefined
  const link = str(x?.uri)
  const thumb = x?.thumb ? blobCid(x.thumb) : undefined
  return {
    status,
    ...(link && isHttps(link)
      ? {
          external: {
            uri: link,
            title: str(x?.title) ?? '',
            description: str(x?.description) ?? '',
            ...(thumb ? {thumb} : {}),
          },
        }
      : {}),
    ...(durationMinutes ? {durationMinutes} : {}),
    createdAt,
  }
}

/** A served pinned post: a strong ref to a post, public or hidden. */
function readPinnedPost(v: unknown): {uri: string; cid: string} | undefined {
  try {
    const r = strongRef(v)
    const t = r.target
    const ok =
      t.kind === 'public'
        ? t.uri.collection === 'app.bsky.feed.post'
        : t.uri.collection === POST || t.uri.collection === 'app.bsky.feed.post'
    return ok ? {uri: (v as {uri: string}).uri, cid: r.cid} : undefined
  } catch {
    return undefined
  }
}

/** Served self-labels: their values. */
function readLabels(v: unknown): string[] | undefined {
  try {
    const values = selfLabels(v)
    return values.length ? values : undefined
  } catch {
    return undefined
  }
}

/**
 * The audience a profile copy is for, as prism names it: a space, or for a
 * community (v0.8.0), its ref.
 */
export type HiddenProfileAudience =
  | {kind: 'group' | 'followers' | 'everyone'; space: string}
  | {kind: 'community'; community: CommunityRef}
  /** Whoever passes the owner's private-account rules (v0.8.1). */
  | {kind: 'private'}

const SPACE_KINDS = ['group', 'followers', 'everyone']

/** A served audience, checked; undefined if malformed. */
export function readProfileAudience(
  v: unknown,
): HiddenProfileAudience | undefined {
  const a = (v ?? {}) as {kind?: unknown; space?: unknown; community?: unknown}
  if (a.kind === 'private') return {kind: 'private'}
  if (a.kind === 'community') {
    try {
      return {kind: 'community', community: readCommunityRef(a.community)}
    } catch {
      return undefined
    }
  }
  return typeof a.kind === 'string' &&
    SPACE_KINDS.includes(a.kind) &&
    typeof a.space === 'string' &&
    a.space.startsWith('at:space/')
    ? {
        kind: a.kind as 'group' | 'followers' | 'everyone',
        space: a.space,
      }
    : undefined
}

export type HiddenPronounSet = {forms: string[]}
export type PronounDisplayMode = 'all' | 'firstOnly'
/** A link as prism serves it; the icon is a bare CID (`getHiddenProfileImage`). */
export type HiddenProfileLink = {url: string; title?: string; icon?: string}

/** Which face of a profile shows. */
export type Face = 'hidden' | 'public'

/** The fields of a profile view the followers-only face replaces. */
export type ProfileLike = {
  did: string
  displayName?: string
  description?: string
  avatar?: string
  banner?: string
}

/**
 * The profile to show: the public one, or with the followers-only name,
 * bio and images in place (a missing image keeps the public one; a missing
 * bio shows none).
 */
export function faceProfile<P extends ProfileLike>(
  profile: P,
  hidden: HiddenProfile | null,
  face: Face,
  images: {avatar?: string; banner?: string},
): P {
  if (!hidden || face === 'public') return profile
  return {
    ...profile,
    displayName: hidden.displayName ?? profile.displayName,
    description: hidden.description ?? '',
    avatar: images.avatar ?? profile.avatar,
    banner: images.banner ?? profile.banner,
  }
}

/** The fields you edit. Empty strings are left out of the record. */
export type HiddenProfileInput = {
  displayName?: string
  description?: string
  /** The short form, written as given (trimmed). */
  pronouns?: string
  /** Written as given; `[]` is kept and means "show none". */
  pronounSets?: HiddenPronounSet[]
  pronounDisplayMode?: PronounDisplayMode
  website?: string
  /** `icon`: a blob from `uploadBlob`, kept as is. */
  links?: {url: string; title?: string; icon?: unknown}[]
  /** A blob from `uploadBlob`, kept as is; `null` removes the image. */
  avatar?: unknown
  banner?: unknown
  avatarAlt?: string
  bannerAlt?: string
}

const ACTORS_PER_CALL = 25

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/** Anything but `firstOnly` reads as `all`. */
export function pronounDisplayMode(v: unknown): PronounDisplayMode {
  return v === 'firstOnly' ? 'firstOnly' : 'all'
}

export function readPronounSets(v: unknown): HiddenPronounSet[] | undefined {
  if (!Array.isArray(v)) return undefined
  const sets: HiddenPronounSet[] = []
  for (const raw of v.slice(0, MAX_PRONOUN_SETS)) {
    const forms = (raw as {forms?: unknown} | null)?.forms
    if (!Array.isArray(forms)) continue
    const kept = forms
      .slice(0, MAX_PRONOUN_FORMS)
      .map(str)
      .filter((f): f is string => f !== undefined)
    if (kept.length > 0) sets.push({forms: kept})
  }
  return sets
}

/**
 * The links to show, in order: https only, without general-purpose
 * shorteners or duplicates (the public profile's display rule), at most 10.
 */
export function showableHiddenLinks(v: unknown): HiddenProfileLink[] {
  const shown: HiddenProfileLink[] = []
  const seen = new Set<string>()
  for (const raw of Array.isArray(v) ? v : []) {
    if (shown.length >= MAX_PROFILE_LINKS) break
    const l = (raw ?? {}) as Record<string, unknown>
    const url = str(l.url)
    if (!url || !isHttps(url)) continue
    const normalized = normalizeProfileLinkUrl(url)
    if (
      !normalized ||
      seen.has(normalized) ||
      isShortenerLink(normalized) ||
      isInsecureLink(normalized)
    ) {
      continue
    }
    seen.add(normalized)
    const link: HiddenProfileLink = {url}
    const title = str(l.title)?.trim()
    if (title) link.title = title
    const icon = str(l.icon)
    if (icon) link.icon = icon
    shown.push(link)
  }
  return shown
}

/** Hidden profiles prism shows the reader, by DID. */
export async function getHiddenProfiles(
  pdsClient: Client,
  actors: string[],
): Promise<Map<string, HiddenProfile>> {
  const found = new Map<string, HiddenProfile>()
  const unique = [...new Set(actors)]
  for (let i = 0; i < unique.length; i += ACTORS_PER_CALL) {
    const out = await umbraeCall<{profiles?: unknown}>(
      pdsClient,
      UMBRAE_METHODS.getProfiles,
      {method: 'POST', body: {actors: unique.slice(i, i + ACTORS_PER_CALL)}},
    )
    for (const raw of Array.isArray(out.profiles) ? out.profiles : []) {
      const p = (raw ?? {}) as Record<string, unknown>
      const did = str(p.did)
      if (!did?.startsWith('did:')) continue
      found.set(did, {
        did,
        handle: str(p.handle),
        displayName: str(p.displayName),
        description: str(p.description),
        pronouns: str(p.pronouns),
        pronounSets: readPronounSets(p.pronounSets),
        pronounDisplayMode:
          p.pronounDisplayMode === undefined
            ? undefined
            : pronounDisplayMode(p.pronounDisplayMode),
        website: str(p.website)?.startsWith('https://')
          ? str(p.website)
          : undefined,
        links: p.links === undefined ? undefined : showableHiddenLinks(p.links),
        avatar: str(p.avatar),
        avatarAlt: str(p.avatarAlt),
        banner: str(p.banner),
        bannerAlt: str(p.bannerAlt),
        audience: readProfileAudience(p.audience),
        updatedAt: str(p.updatedAt),
        ...(readPinnedPost(p.pinnedPost)
          ? {pinnedPost: readPinnedPost(p.pinnedPost)}
          : {}),
        ...(readHiddenStatus(p.status)
          ? {status: readHiddenStatus(p.status)}
          : {}),
        ...(readLabels(p.labels) ? {labels: readLabels(p.labels)} : {}),
      })
    }
  }
  return found
}

/** An image of a hidden profile, as a URL held in memory. */
export async function getHiddenProfileImage(
  pdsClient: Client,
  actor: string,
  cid: string,
): Promise<string> {
  const {bytes, type} = await umbraeCallBytes(
    pdsClient,
    UMBRAE_METHODS.getProfileImage,
    {method: 'POST', body: {actor, cid}},
  )
  return toImageUrl(bytes, type)
}

/** Your own hidden profile record as your PDS has it, or undefined. */
export async function readOwnHiddenProfile(
  pdsClient: Client,
  did: string,
): Promise<Record<string, unknown> | undefined> {
  const space = await getFollowersGroup(pdsClient, did)
  if (!space) return undefined
  try {
    const out = await getSpaceRecord(pdsClient, {
      space: space.toString(),
      repo: did,
      collection: PROFILE,
      rkey: SELF_RKEY,
    })
    return out.value ?? undefined
  } catch (error) {
    if (
      error instanceof UmbraePdsError &&
      (error.error === 'RecordNotFound' || error.status === 404)
    ) {
      return undefined
    }
    throw error
  }
}

/**
 * The v0.6.0 fields of your stored record, for an editor that doesn't edit
 * them to save back unchanged. The full pronoun sets are kept only while the
 * short form is unchanged; a new short form replaces them.
 */
export function keptHiddenProfileFields(
  record: Record<string, unknown> | null | undefined,
  pronouns: string | undefined,
): Pick<
  HiddenProfileInput,
  'pronounSets' | 'pronounDisplayMode' | 'links' | 'avatarAlt' | 'bannerAlt'
> {
  if (!record) return {}
  const sameShort = (str(record.pronouns) ?? '') === (pronouns?.trim() ?? '')
  return {
    pronounSets:
      sameShort && Array.isArray(record.pronounSets)
        ? (record.pronounSets as HiddenPronounSet[])
        : undefined,
    pronounDisplayMode:
      sameShort && record.pronounDisplayMode !== undefined
        ? pronounDisplayMode(record.pronounDisplayMode)
        : undefined,
    links: Array.isArray(record.links)
      ? (record.links as HiddenProfileInput['links'])
      : undefined,
    avatarAlt: str(record.avatarAlt),
    bannerAlt: str(record.bannerAlt),
  }
}

/**
 * The record for `input` in `space`, checked as readers check it. Throws
 * `Invalid`. `updatedAt` (v0.7.0) breaks ties between copies a viewer
 * could see; every write sets it.
 */
export function hiddenProfileRecord(
  did: string,
  input: HiddenProfileInput,
  createdAt: string,
  space: SpaceRef,
  updatedAt: string = createdAt,
  /** The audience list, as stored: only for the profile space (v0.7.3). */
  audiences?: Record<string, unknown>[],
): Record<string, unknown> {
  const record: Record<string, unknown> = {
    $type: PROFILE,
    createdAt,
    updatedAt,
  }
  for (const key of [
    'displayName',
    'description',
    'pronouns',
    'website',
    'avatarAlt',
    'bannerAlt',
  ] as const) {
    const value = input[key]?.trim()
    if (value) record[key] = value
  }
  if (input.pronounSets) {
    record.pronounSets = input.pronounSets.map(set => ({
      forms: set.forms.map(f => f.trim()).filter(Boolean),
    }))
  }
  if (input.pronounDisplayMode) {
    record.pronounDisplayMode = input.pronounDisplayMode
  }
  if (input.links?.length) {
    record.links = input.links.map(l => {
      const link: Record<string, unknown> = {url: l.url.trim()}
      const title = l.title?.trim()
      if (title) link.title = title
      if (l.icon) link.icon = l.icon
      return link
    })
  }
  if (input.avatar) record.avatar = input.avatar
  if (input.banner) record.banner = input.banner
  if (audiences) record.audiences = audiences
  const uri = space.record(did, PROFILE, SELF_RKEY)
  if (!uri.ok) throw new UmbraePdsError(0, 'InvalidGroup')
  validateRecord(uri.value, record)
  return record
}

/** Save your hidden profile. The followers group is made if needed. */
export async function saveHiddenProfile(
  pdsClient: Client,
  did: string,
  input: HiddenProfileInput,
  now: () => string = () => new Date().toISOString(),
): Promise<void> {
  const space = await ensureFollowersGroup(pdsClient, did)
  const record = hiddenProfileRecord(did, input, now(), space)
  await putSpaceRecord(pdsClient, {
    space: space.toString(),
    repo: did,
    collection: PROFILE,
    rkey: SELF_RKEY,
    record,
  })
}
