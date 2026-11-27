import {isPostView, type FeedItem, type PostView} from '../types'

/*
 * A reply in a feed with the thread around it:
 * the thread's first post, then (when posts are missing between) a "View full
 * thread" link, then the post it answers, then the reply. A repost, or a
 * reply whose parent isn't there to show, is shown alone. Bluesky numbers
 * only the feed's own post (1/4…); the parent's number is one less and the
 * first post's is 1, when the reply is numbered.
 */

export type Numbering = {index: number; count: number}

export type Slice = {
  root?: PostView
  /** Posts are missing between the first post and the parent. */
  gap: boolean
  parent?: PostView
  numbers: {root?: Numbering; parent?: Numbering; post?: Numbering}
}

function numberingOf(v: unknown): Numbering | undefined {
  const o = v as {opThreadPostIndex?: unknown; opThreadPostCount?: unknown} | undefined
  const index = o?.opThreadPostIndex
  const count = o?.opThreadPostCount
  if (typeof index !== 'number' || typeof count !== 'number' || !Number.isInteger(index) || !Number.isInteger(count)) return undefined
  return index >= 1 && count >= 1 && index <= count ? {index, count} : undefined
}

const inferred = (n: Numbering | undefined, index: number): Numbering | undefined =>
  n && index >= 1 && index <= n.count ? {index, count: n.count} : undefined

const replyParentUri = (p: PostView) => (p.record.reply as {parent?: {uri?: string}} | undefined)?.parent?.uri

export function sliceOf(item: FeedItem): Slice {
  const own = numberingOf(item)
  const alone: Slice = {gap: false, numbers: {post: own}}
  /* A repost shows the post alone. */
  if (item.reason) return alone
  const parent = item.reply?.parent
  if (!isPostView(parent)) return alone
  const slice: Slice = {gap: false, parent, numbers: {post: own, parent: inferred(own, (own?.index ?? 0) - 1)}}
  const root = item.reply?.root
  if (!isPostView(root) || root.uri === parent.uri) return slice
  slice.root = root
  slice.numbers.root = inferred(own, 1)
  slice.gap = replyParentUri(parent) !== root.uri
  return slice
}

/** What a slice shows once posts shown higher up are left out. */
export type Trimmed = {root: boolean; gap: boolean; parent: boolean; hidden: boolean}

/*
 * a post already shown higher in the list isn't shown
 * again. Leading context that was seen is dropped (with the gap after it); a
 * slice whose own post was seen is dropped whole. A reposted reply stands
 * alone and doesn't count its post as seen.
 */
export function trimSlices(items: readonly FeedItem[], sliceFor: (item: FeedItem) => Slice): Map<FeedItem, Trimmed> {
  const seen = new Set<string>()
  const out = new Map<FeedItem, Trimmed>()
  for (const item of items) {
    const s = sliceFor(item)
    const chain: {key: 'root' | 'parent' | 'post'; uri: string}[] = [
      ...(s.root ? [{key: 'root' as const, uri: s.root.uri}] : []),
      ...(s.parent ? [{key: 'parent' as const, uri: s.parent.uri}] : []),
      {key: 'post', uri: item.post.uri},
    ]
    while (chain.length > 1 && seen.has(chain[0]!.uri)) chain.shift()
    if (seen.has(item.post.uri)) {
      out.set(item, {root: false, gap: false, parent: false, hidden: true})
      continue
    }
    const kept = new Set(chain.map((c) => c.key))
    const repostedReply = !!item.reason && !!item.post.record.reply
    if (!repostedReply) for (const c of chain) seen.add(c.uri)
    out.set(item, {root: kept.has('root'), gap: s.gap && kept.has('root') && kept.has('parent'), parent: kept.has('parent'), hidden: false})
  }
  return out
}
