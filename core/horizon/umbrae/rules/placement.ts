/*
 * Where records go. Ported from Umbrae v0.4.0 (`umbrae/src/placement.rs`,
 * commit 5075356), with v0.8.0's communities (8635cfc); tests in
 * `__tests__/placement-test.ts`.
 *
 * - A reply to a hidden post goes into that post's group, in the replier's
 *   own repo there, so its audience is exactly the parent's.
 * - A hidden reply to a public post goes into whichever group the author
 *   picks, like a new post.
 * - A like or a repost goes into its subject's group.
 * - A quote of a hidden post goes into that post's group; a quote of a
 *   public record goes wherever the author picks. A quote that is also a
 *   reply to a hidden post needs both in the same group.
 * - **In a community**, everyone writes only into their own space: a
 *   reply, like, repost or quote of a post in a community space goes into
 *   the actor's own space for the same community (same type and key). A
 *   reply that also quotes goes there too.
 * - A public record never points at a hidden one: a group URI has no public
 *   meaning, and naming one in public leaks that it exists.
 *
 * Each takes the actor; a malformed actor throws `UmbraePlacementError`.
 */

import {isCommunitySkey} from './community-key'
import {SPACE_TYPE} from './lexicons'
import {containsSpaceUri, type SpaceRecordUri, SpaceRef} from './uri'
import {type Target} from './validate'

/** The actor can't own a space there (not a DID). */
export class UmbraePlacementError extends Error {
  constructor() {
    super('not a space the actor can write in')
    this.name = 'UmbraePlacementError'
  }
}

/**
 * The space `actor` writes into when acting on a hidden record in
 * `subject`: the subject's own, or in a community, the actor's own space
 * for it.
 */
function actingSpace(actor: string, subject: SpaceRef): SpaceRef {
  if (!(subject.spaceType === SPACE_TYPE && isCommunitySkey(subject.skey))) {
    return subject
  }
  const own = SpaceRef.create(actor, subject.spaceType, subject.skey)
  if (!own.ok) throw new UmbraePlacementError()
  return own.value
}

/**
 * The space `actor`'s reply must go into, or undefined when the parent is
 * public and the author chooses.
 */
export function replySpace(
  actor: string,
  parent: Target,
): SpaceRef | undefined {
  return parent.kind === 'hidden'
    ? actingSpace(actor, parent.uri.space)
    : undefined
}

export function likeSpace(actor: string, subject: SpaceRecordUri): SpaceRef {
  return actingSpace(actor, subject.space)
}

export function repostSpace(actor: string, subject: SpaceRecordUri): SpaceRef {
  return actingSpace(actor, subject.space)
}

/**
 * The space `actor`'s quote must go into, or undefined when the quoted
 * record is public and the author chooses.
 */
export function quoteSpace(
  actor: string,
  quoted: Target,
): SpaceRef | undefined {
  return quoted.kind === 'hidden'
    ? actingSpace(actor, quoted.uri.space)
    : undefined
}

/**
 * Whether a record headed for a **public** repo names a hidden record
 * anywhere in its value, including inside its text or another URL. Horizon
 * refuses to write one that does.
 */
export function leaksHidden(value: unknown): boolean {
  if (typeof value === 'string') return containsSpaceUri(value)
  if (Array.isArray(value)) return value.some(leaksHidden)
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).some(leaksHidden)
  }
  return false
}
