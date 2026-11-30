import {type Client} from '@atproto/lex'
import {withRecentViewer} from './state/viewer-overrides'

import type {Bridge} from './horizon/bridge'
import {app} from './lexicons'
import {settings} from './state/settings'
import type {FeedGeneratorView, FeedItem, ListView, ProfileDetailed, ThreadNode} from './types'

/*
 * Reads, through the core lex clients. The AppView client wraps the core
 * agent (member labelers' labels and prism's block state added to
 * answers) and carries the moderation-authority and subscribed-labeler
 * headers, so every read comes back labelled. Account
 * preferences come from the PDS client.
 */
type Page = {feed: FeedItem[]; cursor?: string}

type Opts = {signal?: AbortSignal; headers?: Record<string, string>}

function call<T>(client: Client, method: unknown, params: Record<string, unknown>, opts?: Opts): Promise<T> {
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(params)) if (v !== undefined) clean[k] = v
  return (client.call as unknown as (m: unknown, p: unknown, o?: Opts) => Promise<T>)(method, clean, opts)
}

function contentLanguageHeader(): Record<string, string> | undefined {
  const langs = settings.languages.contentLanguages
  return langs.length ? {'Accept-Language': langs.join(',')} : undefined
}

export type Api = ReturnType<typeof makeApi>

export function makeApi(bridge: Bridge) {
  const av = bridge.clients.appviewClient
  const pds = bridge.clients.pdsClient
  return {
    did: bridge.clients.did,
    timeline: (cursor?: string, signal?: AbortSignal) => call<Page>(av, app.bsky.feed.getTimeline, {limit: 30, cursor}, {signal}),
    thread: (uri: string, signal?: AbortSignal) =>
      call<{thread: ThreadNode}>(av, app.bsky.feed.getPostThread, {uri, depth: 6, parentHeight: 40}, {signal}),
    /* With your recent mutes and blocks of them on top, until the AppView knows them. */
    profile: (actor: string, signal?: AbortSignal) => call<ProfileDetailed>(av, app.bsky.actor.getProfile, {actor}, {signal}).then(withRecentViewer),
    authorFeed: (actor: string, filter: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      call<Page>(
        av,
        app.bsky.feed.getAuthorFeed,
        {actor, limit, cursor, filter, includePins: filter === 'posts_and_author_threads' ? true : undefined},
        {signal},
      ),
    /** Only the viewer's own likes can be read. */
    actorLikes: (actor: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      call<Page>(av, app.bsky.feed.getActorLikes, {actor, limit, cursor}, {signal}),
    preferences: (signal?: AbortSignal) =>
      call<{preferences: Array<{$type: string; [k: string]: unknown}>}>(pds, app.bsky.actor.getPreferences, {}, {signal}),
    /* Feeds are told the languages you read (Settings > Languages). */
    feed: (feed: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      call<Page>(av, app.bsky.feed.getFeed, {feed, limit, cursor}, {signal, headers: contentLanguageHeader()}),
    listFeed: (list: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      call<Page>(av, app.bsky.feed.getListFeed, {list, limit, cursor}, {signal}),
    feedGenerators: (feeds: string[], signal?: AbortSignal) =>
      call<{feeds: FeedGeneratorView[]}>(av, app.bsky.feed.getFeedGenerators, {feeds}, {signal}),
    list: (list: string, signal?: AbortSignal) => call<{list: ListView}>(av, app.bsky.graph.getList, {list, limit: 1}, {signal}),
  }
}
