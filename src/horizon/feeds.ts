import {type FeedAPI, type FeedAPIResponse} from '#/features/followingV2/home/api/types'
import {horizonFeedApi} from '#/horizon/private/feed/legacy'
import {privateTabDescriptor} from '#/horizon/private/feed/keys'

import type {FeedItem} from '../types'
import type {Bridge} from './bridge'

/*
 * Feeds other than Following, wrapped the way the shared code wraps them: through
 * `horizonFeedApi`, which resolves quoted kryphocron posts on every feed and,
 * on profiles, merges the owner's kryphocron posts into Posts and Replies,
 * shows a pinned kryphocron post first, serves the Kryphocron tab from prism,
 * and merges kryphocron likes into the viewer's own Likes tab. Without a
 * kryphocron source it hands back the plain feed.
 *
 * Feed names follow the shared descriptors: `feedgen|<uri>`, `list|<uri>`,
 * `author|<did>|<filter>`, `likes|<did>`.
 */
export type Page = {feed: FeedItem[]; cursor?: string}

class PlainFeedAPI implements FeedAPI {
  constructor(private readonly page: (cursor: string | undefined, limit: number, signal?: AbortSignal) => Promise<Page>) {}
  async peekLatest() {
    return (await this.page(undefined, 1)).feed[0]
  }
  async fetch({cursor, limit, signal}: {cursor: string | undefined; limit: number; signal?: AbortSignal}): Promise<FeedAPIResponse> {
    const res = await this.page(cursor, limit, signal)
    return {feed: res.feed, cursor: res.cursor}
  }
}

/** A feed's fetcher, wrapped for kryphocron when the account has a source. */
export function wrappedFeed(
  bridge: Bridge,
  desc: string,
  page: (cursor: string | undefined, limit: number, signal?: AbortSignal) => Promise<Page>,
) {
  const api = horizonFeedApi(desc, bridge.source(), new PlainFeedAPI(page))
  return async (cursor?: string): Promise<Page> => {
    const res = await api.fetch({cursor, limit: 30})
    return {feed: res.feed as unknown as FeedItem[], cursor: res.cursor}
  }
}

export const kryphocronTabDesc = privateTabDescriptor

export type ProfileTab = 'posts' | 'replies' | 'media' | 'videos' | 'likes' | 'kryphocron'

export const AUTHOR_FILTER: Record<Exclude<ProfileTab, 'likes' | 'kryphocron'>, string> = {
  posts: 'posts_and_author_threads',
  replies: 'posts_with_replies',
  media: 'posts_with_media',
  videos: 'posts_with_video',
}

export function profileTabDesc(did: string, tab: ProfileTab) {
  if (tab === 'kryphocron') return privateTabDescriptor(did)
  if (tab === 'likes') return `likes|${did}`
  return `author|${did}|${AUTHOR_FILTER[tab]}`
}
