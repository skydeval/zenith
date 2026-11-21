import {createRoot} from 'solid-js'

import type {Api} from '../api'
import type {Bridge} from '../horizon/bridge'
import type {FeedItem} from '../types'
import {createFeed, type Feed} from './feed'

/*
 * Feeds are created outside any component, so their posts and scroll
 * position outlive the screens that show them.
 */
const feeds = new Map<string, Feed>()

function cachedFeed(key: string, make: () => Feed) {
  let f = feeds.get(key)
  if (!f) {
    f = createRoot(make)
    feeds.set(key, f)
  }
  return f
}

/*
 * Following runs through the shared timeline merge, so kryphocron posts
 * arrive in it the same way. The merge's cursors encode whether a kryphocron
 * source was present, so the key includes it: when membership is confirmed
 * after the first page, the feed starts again with the merged API.
 */
export function homeFeed(bridge: Bridge) {
  const merged = !!bridge.source()
  return cachedFeed(`following:${merged ? 'merged' : 'plain'}`, () => {
    const api = bridge.followingApi()
    return createFeed(async (cursor) => {
      const page = await api.fetch({cursor, limit: 30})
      return {feed: page.feed as unknown as FeedItem[], cursor: page.cursor}
    })
  })
}

export function authorFeed(api: Api, actor: string) {
  return cachedFeed(`author:${actor}`, () => createFeed((cursor) => api.authorFeed(actor, cursor)))
}

export function generatorFeed(api: Api, uri: string) {
  return cachedFeed(`feed:${uri}`, () => createFeed((cursor) => api.feed(uri, cursor)))
}

export function listFeed(api: Api, uri: string) {
  return cachedFeed(`list:${uri}`, () => createFeed((cursor) => api.listFeed(uri, cursor)))
}
