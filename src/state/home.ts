import {createRoot} from 'solid-js'

import type {Api} from '../api'
import type {Bridge} from '../horizon/bridge'
import {profileTabDesc, type ProfileTab, wrappedFeed} from '../horizon/feeds'
import type {FeedItem} from '../types'
import {createFeed, type Feed} from './feed'

/*
 * Feeds are created outside any component, so their posts and scroll
 * position outlive the screens that show them.
 *
 * Every feed runs through the shared kryphocron wrapping. Its cursors encode
 * whether a kryphocron source was present, so each key includes that: when
 * membership is confirmed after a first page, the feed starts again wrapped.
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

const mode = (bridge: Bridge) => (bridge.source() ? 'merged' : 'plain')

export function homeFeed(bridge: Bridge) {
  return cachedFeed(`following:${mode(bridge)}`, () => {
    const api = bridge.followingApi()
    return createFeed(async (cursor) => {
      const page = await api.fetch({cursor, limit: 30})
      return {feed: page.feed as unknown as FeedItem[], cursor: page.cursor}
    })
  })
}

export function profileFeed(api: Api, bridge: Bridge, did: string, tab: ProfileTab) {
  const desc = profileTabDesc(did, tab)
  return cachedFeed(`${desc}:${mode(bridge)}`, () =>
    createFeed(
      wrappedFeed(bridge, desc, (cursor, limit, signal) => {
        if (tab === 'likes') return api.actorLikes(did, cursor, limit, signal)
        if (tab === 'kryphocron') return Promise.resolve({feed: []})
        return api.authorFeed(did, desc.split('|')[2]!, cursor, limit, signal)
      }),
    ),
  )
}

export function generatorFeed(api: Api, bridge: Bridge, uri: string) {
  const desc = `feedgen|${uri}`
  return cachedFeed(`${desc}:${mode(bridge)}`, () =>
    createFeed(wrappedFeed(bridge, desc, (cursor, limit, signal) => api.feed(uri, cursor, limit, signal))),
  )
}

export function listFeed(api: Api, bridge: Bridge, uri: string) {
  const desc = `list|${uri}`
  return cachedFeed(`${desc}:${mode(bridge)}`, () =>
    createFeed(wrappedFeed(bridge, desc, (cursor, limit, signal) => api.listFeed(uri, cursor, limit, signal))),
  )
}
