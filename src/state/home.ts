import {createRoot} from 'solid-js'

import type {Api} from '../api'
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

export function homeFeed(api: Api) {
  return cachedFeed('following', () => createFeed((cursor) => api.timeline(cursor)))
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
