/*
 * Umbrae's sign-in permissions (design §2.1).
 *
 * Asked for (`UMBRAE_SCOPES`): all of Umbrae in one consent, so a new
 * feature never needs another sign-in: every collection in the user's own
 * spaces, private space and shared lists (with making, changing and
 * deleting them), acting in others' spaces and private spaces, and reading
 * the lists the user subscribes to. The Umbrae lexicons are published, so
 * a PDS resolves the wildcard collections.
 *
 * Checked (`hasUmbrae*Scopes`): each feature's own requirements, below, so
 * a session granted the older explicit lists keeps everything it had. The
 * wildcard grants cover them (`covers`).
 *
 * 1. Read any group the user may read, and write their own posts, replies,
 *    likes and reposts in it (reposts from Umbrae v0.4.0; a session granted
 *    before them signs in again).
 * 2. Manage the user's own groups (create, name, members, delete), and keep
 *    bookmarks in their only-me group.
 * 3. Umbrae v0.4.2's records: the hidden profile (in the user's followers
 *    group), hidden follows (in only-me), and thread and post gates (in the
 *    gated post's group, which may be someone else's).
 *
 * 4. The one hidden profile (v0.7.4): create the profile space, write the
 *    profile in it, and (v0.8.0) update the space's allowed apps.
 * 5. The user's own community spaces (v0.8.0): create one, then post,
 *    reply, like, repost, and write feeds and gates there. Members read
 *    communities through the app, so no `authority=*` is asked for them.
 * 6. The Private account (v0.8.1; approvals v0.9.1): the user's own
 *    private space (its records, the rules, approvals of followers, and
 *    making, changing or deleting the space), and
 *    replying, liking, reposting and gating their replies in other
 *    private accounts' spaces. The `tools.umbrae.private` lexicon is
 *    published, so a PDS can resolve the scope.
 * 7. Lexicon parity (v0.10.6, published by prism): verifications, feed
 *    generators, starter packs, opt-outs and list subscriptions in the
 *    user's own spaces; opting out of others' reference lists; the hidden
 *    status beside the profile; and the block space (create and delete it,
 *    block and unblock). Removing a blocked account from the user's groups
 *    and followers is the existing `manage=update`.
 *
 * The first two are what hidden posts need; a session without the third
 * keeps hidden posts and only lacks the v0.4.2 features until the user
 * agrees again (so testers who turned hidden posts on aren't switched off),
 * and likewise for the fourth (the one profile), the fifth (communities),
 * the sixth (the Private account) and the seventh (lexicon parity).
 *
 * `space:` is the protocol's scope name; Horizon calls these groups.
 */

/** What hidden posts need. */
const UMBRAE_CORE_SCOPES = [
  'space:tools.umbrae.space?authority=*&collection=tools.umbrae.post&collection=tools.umbrae.like&collection=tools.umbrae.repost',
  'space:tools.umbrae.space?collection=tools.umbrae.group&collection=tools.umbrae.bookmark&collection=tools.umbrae.list&collection=tools.umbrae.listitem&collection=tools.umbrae.exemption&manage=create&manage=update&manage=delete',
] as const

/** Private accounts, hidden profiles, hidden follows and gates (v0.4.2). */
const UMBRAE_ACCOUNT_SCOPES = [
  'space:tools.umbrae.space?authority=*&collection=tools.umbrae.profile&collection=tools.umbrae.follow&collection=tools.umbrae.threadgate&collection=tools.umbrae.postgate',
] as const

/** The one hidden profile, in the profile space (v0.7.4). */
const UMBRAE_PROFILE_SCOPES = [
  'space:tools.umbrae.space?skey=profile&collection=tools.umbrae.profile&manage=create&manage=update',
] as const

/** The user's own community spaces (v0.8.0). */
const UMBRAE_COMMUNITY_SCOPES = [
  'space:tools.umbrae.space?collection=tools.umbrae.post&collection=tools.umbrae.like&collection=tools.umbrae.repost&collection=tools.umbrae.feed&collection=tools.umbrae.threadgate&collection=tools.umbrae.postgate&manage=create',
] as const

/** The Private account: your own space, and acting in others' (v0.8.1). */
const UMBRAE_PRIVATE_SCOPES = [
  'space:tools.umbrae.private?collection=app.bsky.feed.post&collection=app.bsky.feed.repost&collection=app.bsky.feed.like&collection=app.bsky.feed.threadgate&collection=app.bsky.feed.postgate&collection=tools.umbrae.private.rules&collection=tools.umbrae.private.approval&manage=create&manage=update&manage=delete',
  'space:tools.umbrae.private?authority=*&collection=app.bsky.feed.post&collection=app.bsky.feed.repost&collection=app.bsky.feed.like&collection=app.bsky.feed.postgate',
] as const

/** Lexicon parity: blocks, status, verifications, generators, packs (v0.10.6). */
const UMBRAE_PARITY_SCOPES = [
  'space:tools.umbrae.space?collection=app.bsky.graph.verification&collection=tools.umbrae.feedGenerator&collection=tools.umbrae.starterpack&collection=tools.umbrae.listOptOut&collection=tools.umbrae.listSubscription',
  'space:tools.umbrae.space?authority=*&collection=tools.umbrae.listOptOut',
  'space:tools.umbrae.space?skey=profile&collection=app.bsky.actor.status',
  'space:tools.umbrae.space?skey=blocks&collection=app.bsky.graph.block&manage=create&manage=delete',
] as const

/** Every Umbrae permission a sign-in asks for: all of it, at once. */
export const UMBRAE_SCOPES = [
  'space:tools.umbrae.space?collection=*&manage=create&manage=update&manage=delete',
  'space:tools.umbrae.space?authority=*&collection=*',
  'space:tools.umbrae.private?collection=*&manage=create&manage=update&manage=delete',
  'space:tools.umbrae.private?authority=*&collection=*',
  'space:tools.umbrae.listSpace?collection=*&manage=create&manage=update&manage=delete',
  'space:tools.umbrae.listSpace?authority=*&action=read',
] as const

/** The explicit lists asked for before (each feature's requirements). */
export const UMBRAE_FEATURE_SCOPES = [
  ...UMBRAE_CORE_SCOPES,
  ...UMBRAE_ACCOUNT_SCOPES,
  ...UMBRAE_PROFILE_SCOPES,
  ...UMBRAE_COMMUNITY_SCOPES,
  ...UMBRAE_PRIVATE_SCOPES,
  ...UMBRAE_PARITY_SCOPES,
] as const

/**
 * `base` with Umbrae's permissions appended.
 */
export function withUmbraeScopes(base: string): string {
  return [base, ...UMBRAE_SCOPES].join(' ')
}

type ParsedScope = {resource: string; params: Map<string, Set<string>>}

function parseScope(scope: string): ParsedScope | undefined {
  const [resource, query = ''] = scope.split('?', 2)
  if (!resource) return undefined
  const params = new Map<string, Set<string>>()
  try {
    for (const [key, value] of new URLSearchParams(query)) {
      const values = params.get(key) ?? new Set<string>()
      values.add(value)
      params.set(key, values)
    }
  } catch {
    return undefined
  }
  return {resource: decodeURIComponent(resource), params}
}

/**
 * Whether `granted` allows at least everything `wanted` asks for:
 * - `collection`: `*` granted covers any collection;
 * - `skey`: a grant naming no key covers any key;
 * - `authority`: `*` granted covers any authority asked for;
 * - `action`: a grant naming none has every action;
 * - anything else (`manage`): each value asked for must be granted.
 */
function covers(granted: ParsedScope, wanted: ParsedScope): boolean {
  if (granted.resource !== wanted.resource) return false
  for (const [key, values] of wanted.params) {
    const have = granted.params.get(key)
    if (!have) {
      if (key === 'skey' || key === 'action') continue
      return false
    }
    for (const value of values) {
      if (have.has(value)) continue
      if ((key === 'authority' || key === 'collection') && have.has('*')) {
        continue
      }
      return false
    }
  }
  return true
}

function grantsAll(
  granted: string | undefined,
  scopes: readonly string[],
): boolean {
  if (!granted) return false
  const parts = granted
    .split(/\s+/)
    .filter(Boolean)
    .map(parseScope)
    .filter(each => each !== undefined)
  return scopes.every(scope => {
    const wanted = parseScope(scope)
    return !!wanted && parts.some(part => covers(part, wanted))
  })
}

/**
 * Whether a granted scope string carries the permissions hidden posts need.
 * Compared by meaning, not text: a server may hand the scopes back with
 * their parameters reordered or encoded differently. A server that doesn't
 * know them (live Locus) drops them silently, and the session then can't use
 * Umbrae.
 */
export function hasUmbraeScopes(granted: string | undefined): boolean {
  return grantsAll(granted, UMBRAE_CORE_SCOPES)
}

/**
 * Whether a granted scope string also carries v0.4.2's permissions: private
 * accounts, the hidden profile, hidden follows and gates.
 */
export function hasUmbraeAccountScopes(granted: string | undefined): boolean {
  return grantsAll(granted, [...UMBRAE_CORE_SCOPES, ...UMBRAE_ACCOUNT_SCOPES])
}

/**
 * Whether a granted scope string also carries v0.7.4's permission for the
 * one hidden profile.
 */
export function hasUmbraeProfileScopes(granted: string | undefined): boolean {
  return grantsAll(granted, [
    ...UMBRAE_CORE_SCOPES,
    ...UMBRAE_ACCOUNT_SCOPES,
    ...UMBRAE_PROFILE_SCOPES,
  ])
}

/**
 * Whether a granted scope string also carries v0.8.0's permission for the
 * user's own community spaces.
 */
export function hasUmbraeCommunityScopes(granted: string | undefined): boolean {
  return grantsAll(granted, [...UMBRAE_CORE_SCOPES, ...UMBRAE_COMMUNITY_SCOPES])
}

/**
 * Whether an OAuth session was granted Umbrae's permissions, read from its
 * token, never from what was asked for (design §2.3). A password session, or
 * any failure, is a no.
 */
export async function sessionHasUmbrae(session: {
  getTokenInfo?: (refresh?: boolean | 'auto') => Promise<{scope?: string}>
}): Promise<boolean> {
  return hasUmbraeScopes(await sessionScope(session))
}

/**
 * The scope an OAuth session was granted, read from its token; undefined
 * for a password session or any failure.
 */
export async function sessionScope(session: {
  getTokenInfo?: (refresh?: boolean | 'auto') => Promise<{scope?: string}>
}): Promise<string | undefined> {
  if (!session.getTokenInfo) return undefined
  try {
    return (await session.getTokenInfo(false)).scope
  } catch {
    return undefined
  }
}

/**
 * Whether a granted scope string also carries v0.8.1's permissions for
 * the Private account.
 */
export function hasUmbraePrivateScopes(granted: string | undefined): boolean {
  return grantsAll(granted, [...UMBRAE_CORE_SCOPES, ...UMBRAE_PRIVATE_SCOPES])
}

/**
 * Whether a granted scope string also carries v0.10.6's permissions:
 * hidden blocks and status, verifications, generators, starter packs and
 * opt-outs.
 */
export function hasUmbraeParityScopes(granted: string | undefined): boolean {
  return grantsAll(granted, [...UMBRAE_CORE_SCOPES, ...UMBRAE_PARITY_SCOPES])
}
