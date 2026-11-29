/*
 * A post across a block, as Bluesky's `blockedPost` (Umbrae v0.10.8): read
 * from what the serving app sends for a hidden or private post whose author
 * blocks the viewer, or whom the viewer blocks. Kept apart from `read.ts`
 * so private-account reads use it without the serving app's calls.
 */

/**
 * A post by an author who blocks the viewer, or whom the viewer blocks, in
 * Bluesky's `blockedPost` shape. prism serves one (Umbrae v0.10.8) where a
 * hidden block is between the viewer and a hidden post's author.
 */
export type BlockedPostView = {
  $type: 'app.bsky.feed.defs#blockedPost'
  uri: string
  blocked: true
  author: {did: string; viewer?: {blockedBy?: boolean; blocking?: string}}
}

/**
 * The types a post across a block may come as: Bluesky's, prism's own, and
 * Umbrae's from v0.10.8. Each is read as Bluesky's.
 */
const BLOCKED_POST_TYPES = [
  'app.bsky.feed.defs#blockedPost',
  'app.nearhorizon.umbrae.defs#blockedPost',
  'tools.umbrae.community.defs#blockedPost',
]

const isBlockedType = (t: unknown) =>
  typeof t === 'string' && BLOCKED_POST_TYPES.includes(t)

/**
 * A served blocked post, checked: a `blockedPost` with an address and an
 * author's DID, on its own or as a thread node's `post`, as Bluesky's.
 */
export function readBlockedPost(
  v: unknown,
  me?: string,
): BlockedPostView | undefined {
  if (!v || typeof v !== 'object') return undefined
  const node = v as {$type?: unknown; post?: unknown}
  const b = (isBlockedType(node.$type) ? v : node.post) as
    Record<string, unknown> | undefined
  if (!b || !isBlockedType(b.$type)) return undefined
  const author = (b.author ?? {}) as {did?: unknown; viewer?: unknown}
  if (typeof b.uri !== 'string' || typeof author.did !== 'string') {
    return undefined
  }
  if (!author.did.startsWith('did:')) return undefined
  const viewer = (author.viewer ?? {}) as {
    blockedBy?: unknown
    blocking?: unknown
  }
  // A public block's address as sent; a hidden one's `true` as the block
  // list hidden blocks show as in your own views, at `me`.
  const blocking =
    typeof viewer.blocking === 'string'
      ? viewer.blocking
      : viewer.blocking === true && me
        ? `at://${me}/tools.umbrae.list/blocks`
        : undefined
  const view = {
    ...(viewer.blockedBy === true ? {blockedBy: true} : {}),
    ...(blocking ? {blocking} : {}),
  }
  return {
    $type: 'app.bsky.feed.defs#blockedPost',
    uri: b.uri,
    blocked: true,
    author: {
      did: author.did,
      ...(Object.keys(view).length ? {viewer: view} : {}),
    },
  }
}
