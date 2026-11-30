/*
 * Member labeler ids. Kept apart from the rest so the request guard, which
 * every lex client loads, imports nothing else.
 */

/** What the member labelers' ids look like. */
export const MEMBER_LABELER_ID =
  /^did:web:[^:/?#\s]+(?::[^:/?#\s]+)*:labeler:[^:/?#\s]+$/

let known = new Set<string>()
let publicIds = new Set<string>()

/**
 * The ids prism listed for the current account: its member labelers, and
 * the public ones it marked `public` (never member labelers, whatever their
 * shape).
 */
export function setKnownMemberLabelerIds(
  ids: Iterable<string>,
  publics: Iterable<string> = [],
) {
  known = new Set(ids)
  publicIds = new Set(publics)
}

/**
 * Whether `did` names a member labeler: one prism listed, or any id of their
 * shape (so nothing slips out before the list arrives), unless prism marked
 * it public.
 */
export function isMemberLabelerId(did: string | undefined): boolean {
  if (!did || publicIds.has(did)) return false
  return known.has(did) || MEMBER_LABELER_ID.test(did)
}
