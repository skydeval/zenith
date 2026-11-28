/*
 * The public posts of accounts followed privately, for Following (Umbrae
 * v0.4.2). Posts and reposts, no replies, as Following shows a followed
 * account. An account the reader also follows publicly is already in
 * Following, so its posts are left out. So are accounts the reader mutes or
 * blocks.
 *
 * prism serves them as one feed, `getFollowingTimeline`, read with
 * `getHiddenFollowingTimeline`; Following uses that. `followedAuthorPage`
 * reads one account's public author feed from the AppView instead.
 */

import {type Client} from '@atproto/lex'

import {app} from '#/lexicons'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {isSpaceUri} from './rules/uri'

type FeedViewPost = app.bsky.feed.defs.FeedViewPost

type Viewer = {
  following?: string
  muted?: boolean
  blocking?: string
  blockedBy?: boolean
}

/** Items asked per author feed page. */
export const FOLLOWED_PAGE_LIMIT = 20

/** The account behind a row: the reposter of a repost, else the author. */
function actorOf(item: FeedViewPost): {did?: string; viewer?: Viewer} {
  const reason = item.reason as
    {$type?: string; by?: {did?: string; viewer?: Viewer}} | undefined
  if (reason?.$type === 'app.bsky.feed.defs#reasonRepost' && reason.by) {
    return reason.by
  }
  return item.post.author
}

function keepOut(viewer: Viewer | undefined) {
  return !!(viewer?.muted || viewer?.blocking || viewer?.blockedBy)
}

/**
 * One page of `actor`'s public posts and reposts. Empty, with no cursor,
 * when the reader follows `actor` publicly (Following already has them).
 */
export async function followedAuthorPage(
  appview: Client,
  actor: string,
  cursor: string | undefined,
): Promise<{feed: FeedViewPost[]; cursor: string | undefined}> {
  const answer = await appview.call(app.bsky.feed.getAuthorFeed, {
    actor: actor as `did:${string}:${string}`,
    filter: 'posts_no_replies',
    limit: FOLLOWED_PAGE_LIMIT,
    ...(cursor ? {cursor} : {}),
  })
  const feed = answer.feed ?? []
  const own = feed.map(actorOf).find(each => each.did === actor)
  if (own?.viewer?.following || keepOut(own?.viewer)) {
    return {feed: [], cursor: undefined}
  }
  return {
    feed: feed.filter(item => {
      if (keepOut(actorOf(item).viewer)) return false
      return !keepOut(item.post.author.viewer)
    }),
    cursor: answer.cursor,
  }
}

/**
 * One page of public posts and reposts by accounts you follow hidden, from
 * the serving app, newest first. Muted and blocked accounts are left out
 * here too; anything that isn't a public post is dropped.
 */
export async function getHiddenFollowingTimeline(
  pds: Client,
  {limit = FOLLOWED_PAGE_LIMIT, cursor}: {limit?: number; cursor?: string} = {},
): Promise<{feed: FeedViewPost[]; cursor?: string}> {
  const out = await umbraeCall<{feed?: unknown; cursor?: unknown}>(
    pds,
    UMBRAE_METHODS.getFollowingTimeline,
    {method: 'POST', body: {limit, ...(cursor ? {cursor} : {})}},
  )
  const feed = Array.isArray(out.feed)
    ? (out.feed as FeedViewPost[]).filter(
        item =>
          typeof item?.post?.uri === 'string' &&
          item.post.uri.startsWith('at://') &&
          !isSpaceUri(item.post.uri) &&
          !keepOut(actorOf(item).viewer),
      )
    : []
  return {
    feed,
    ...(typeof out.cursor === 'string' ? {cursor: out.cursor} : {}),
  }
}
