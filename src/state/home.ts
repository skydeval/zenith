import {createRoot} from 'solid-js'

import type {Api} from '../api'
import {createFeed, type Feed} from './feed'

/*
 * Feeds are created outside any component, so their signals outlive the
 * screens that show them.
 */
let home: Feed | undefined
const authors = new Map<string, Feed>()

export function homeFeed(api: Api) {
  home ??= createRoot(() => createFeed((cursor) => api.timeline(cursor)))
  return home
}

export function authorFeed(api: Api, actor: string) {
  let f = authors.get(actor)
  if (!f) {
    f = createRoot(() => createFeed((cursor) => api.authorFeed(actor, cursor)))
    authors.set(actor, f)
  }
  return f
}
