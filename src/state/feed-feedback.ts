import {createContext, useContext} from 'solid-js'

import {PROD_FEEDS, STAGING_FEEDS} from '#/lib/constants'

import {app} from '../lexicons'
import type {Bridge} from '../horizon/bridge'

/*
 * Feed feedback: in a custom feed that
 * takes interactions (or one of Bluesky's own Discover feeds), a post's menu
 * offers "Show more like this" and "Show less like this", sent to the feed
 * generator itself through its `#bsky_fg` service. Only these explicit
 * requests are sent; nothing is sent for what you scroll past.
 */
export type FeedFeedback = {uri: string; proxyDid: string}

export const FeedFeedbackContext = createContext<() => FeedFeedback | undefined>(() => undefined)

export function useFeedFeedback() {
  return useContext(FeedFeedbackContext)
}

const FEEDBACK_FEEDS: readonly string[] = [...PROD_FEEDS, ...STAGING_FEEDS]

/** Whether a feed takes Show more and Show less: it says so, or it is one of Bluesky's Discover feeds. */
export function takesFeedback(view: {uri: string; did?: string; acceptsInteractions?: boolean}): boolean {
  return !!view.did && (!!view.acceptsInteractions || FEEDBACK_FEEDS.includes(`feedgen|${view.uri}`))
}

export type Interaction = {
  item: string
  event: 'app.bsky.feed.defs#requestMore' | 'app.bsky.feed.defs#requestLess'
  feedContext?: string
  reqId?: string
}

export function sendFeedback(bridge: Bridge, feed: FeedFeedback, interaction: Interaction): Promise<unknown> {
  return bridge.clients.appviewClient
    .call(app.bsky.feed.sendInteractions, {interactions: [interaction] as never, feed: feed.uri as never}, {service: `${feed.proxyDid}#bsky_fg` as never})
    .catch(() => {})
}
