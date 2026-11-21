import type {FeedItem, PostView, ProfileBasic} from '../types'

/*
 * The Following feed's rules, as the shared FeedTuner applies them for
 * 'following' (state/preferences/feed-tuners.tsx, lib/api/feed-manip.ts):
 * drop orphaned replies; drop reposts and quote posts if the account hides
 * them; hide replies entirely, or show only replies in conversations with
 * people you follow; drop muted threads; show each thread once.
 */
export type FollowingPrefs = {hideReplies?: boolean; hideReposts?: boolean; hideQuotePosts?: boolean}

const POST_VIEW = 'app.bsky.feed.defs#postView'
const REPOST = 'app.bsky.feed.defs#reasonRepost'

function asPost(v: unknown): PostView | undefined {
  const p = v as (PostView & {$type?: string}) | undefined
  if (!p || typeof p !== 'object') return undefined
  if (p.$type && p.$type !== POST_VIEW) return undefined
  return p.uri && p.author ? p : undefined
}

type Authors = {author: ProfileBasic; parent?: ProfileBasic; grandparent?: ProfileBasic; root?: ProfileBasic}

function authorsOf(item: FeedItem): Authors {
  const reply = item.reply as (FeedItem['reply'] & {grandparentAuthor?: ProfileBasic}) | undefined
  return {
    author: item.post.author,
    parent: asPost(reply?.parent)?.author,
    grandparent: reply?.grandparentAuthor,
    root: asPost(reply?.root)?.author,
  }
}

const isRepost = (item: FeedItem) => item.reason?.$type === REPOST
const isReply = (item: FeedItem) => !!item.post.record?.reply

function isQuote(item: FeedItem) {
  const t = item.post.embed?.$type
  return t === 'app.bsky.embed.record#view' || t === 'app.bsky.embed.recordWithMedia#view'
}

function isOrphan(item: FeedItem) {
  if (!isReply(item) || item.reason) return false
  if (!item.reply) return true
  return !asPost(item.reply.parent) || !asPost(item.reply.root)
}

function sameAuthor(a: Authors) {
  const did = a.author.did
  return [a.parent, a.grandparent, a.root].every((p) => !p || p.did === did)
}

const selfOrFollowing = (p: ProfileBasic, viewer: string) => p.did === viewer || !!p.viewer?.following

function showReplyInFollowing(a: Authors, viewer: string) {
  if (!selfOrFollowing(a.author, viewer)) return false
  if (sameAuthor(a)) return true
  return [a.parent, a.grandparent, a.root].some((p) => !!p && p.did !== a.author.did && selfOrFollowing(p, viewer))
}

function rootUri(item: FeedItem) {
  return asPost(item.reply?.root)?.uri ?? item.post.uri
}

/**
 * Filter one page of the Following feed. `seenRoots` carries across pages,
 * so a thread already shown isn't shown again further down.
 */
export function tuneFollowing(items: FeedItem[], prefs: FollowingPrefs, viewer: string, seenRoots: Set<string>): FeedItem[] {
  return items.filter((item) => {
    const repost = isRepost(item)
    if (isOrphan(item)) return false
    if (prefs.hideReposts && repost) return false
    if (isReply(item) && !repost) {
      const a = authorsOf(item)
      if (prefs.hideReplies ? !sameAuthor(a) : !showReplyInFollowing(a, viewer)) return false
    }
    if (prefs.hideQuotePosts && isQuote(item)) return false
    if ((item.post.viewer as {threadMuted?: boolean} | undefined)?.threadMuted) return false
    if (!repost) {
      const root = rootUri(item)
      if (seenRoots.has(root)) return false
      seenRoots.add(root)
    }
    return true
  })
}
