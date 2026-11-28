/*
 * A profile's Hidden tab as a stock feed (Umbrae parity stage 1d): the
 * person's hidden posts and reposts from groups the reader shares with them,
 * through prism's `getAuthorFeed`, as stock feed rows. The tab is the stock
 * profile feed section over the descriptor `author|<did>|horizon_hidden`, as
 * kryphocron's Private tab is over `author|<did>|horizon_private`, so it gets
 * the stock list, loading, empty, error, refresh and moderation.
 *
 * Someone sharing no group answers the same empty page as someone with no
 * hidden posts: the tab never tells who is in which group. Never persisted.
 */

import {type FeedAPI, type FeedAPIResponse} from '#/lib/api/feed/types'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {umbraeReadable} from './gate'
import {getHiddenAuthorFeed, isInvalidCursor} from './read'
import {hiddenFeedRows} from './timeline'

/** The filter of a profile's Hidden tab feed. */
export const HIDDEN_TAB_FILTER = 'horizon_hidden'

/**
 * The feed descriptor of `did`'s Hidden tab. A plain string, so the stock
 * `FeedDescriptor` is not widened; callers cast where a stock prop needs it.
 */
export function hiddenTabDescriptor(did: string): string {
  return `author|${did}|${HIDDEN_TAB_FILTER}`
}

/** The DID a Hidden tab descriptor names, or `undefined`. */
export function hiddenTabDid(feedDesc: string): string | undefined {
  const [kind, did, filter, ...rest] = feedDesc.split('|')
  if (kind !== 'author' || filter !== HIDDEN_TAB_FILTER || rest.length) {
    return undefined
  }
  return did || undefined
}

const EMPTY: FeedAPIResponse = {feed: []}

class HiddenAuthorFeedAPI implements FeedAPI {
  constructor(private readonly actor: string) {}

  async peekLatest() {
    const {feed} = await this.fetch({cursor: undefined, limit: 1})
    return feed[0]
  }

  async fetch({
    cursor,
    limit,
  }: {
    cursor: string | undefined
    limit: number
  }): Promise<FeedAPIResponse> {
    const clients = getCurrentClients()
    if (!clients) return EMPTY
    if (!(await umbraeReadable(clients.did, clients.pdsClient))) return EMPTY
    let page
    try {
      page = await getHiddenAuthorFeed(clients.pdsClient, {
        actor: this.actor,
        ...(cursor ? {cursor} : {}),
        limit,
      })
    } catch (error) {
      // A sealed cursor prism no longer opens: nothing more below.
      if (cursor && isInvalidCursor(error)) return EMPTY
      throw error
    }
    return {
      feed: await hiddenFeedRows(clients, page.items),
      ...(page.cursor ? {cursor: page.cursor} : {}),
    }
  }
}

/** The Hidden tab's API for its descriptor; any other feed's `api` as it is. */
export function withHiddenAuthorFeed(feedDesc: string, api: FeedAPI): FeedAPI {
  const actor = hiddenTabDid(feedDesc)
  return actor ? new HiddenAuthorFeedAPI(actor) : api
}
