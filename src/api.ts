import type {OAuthSession} from './auth'
import type {FeedGeneratorView, FeedItem, ListView, ProfileDetailed, ThreadNode} from './types'

/*
 * Plain XRPC over the OAuth session's fetch handler. Requests go to the
 * account's PDS, which proxies app.bsky reads to the AppView named in the
 * atproto-proxy header. No lexicon library: the shell only reads.
 */
const APPVIEW = 'did:web:api.bsky.app#bsky_appview'

export class XrpcError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
    message: string,
  ) {
    super(message)
  }
}

type ParamValue = string | number | undefined | string[]
type Params = Record<string, ParamValue>

/**
 * `proxy: false` sends the call to the PDS itself, for the methods it answers
 * directly (account preferences).
 */
async function get<T>(
  session: OAuthSession,
  nsid: string,
  params: Params,
  signal?: AbortSignal,
  proxy = true,
): Promise<T> {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue
    if (Array.isArray(v)) for (const item of v) qs.append(k, item)
    else qs.set(k, String(v))
  }
  const res = await session.fetchHandler(`/xrpc/${nsid}?${qs}`, {
    headers: proxy ? {'atproto-proxy': APPVIEW} : {},
    signal,
  })
  if (!res.ok) {
    let body: {error?: string; message?: string} = {}
    try {
      body = await res.json()
    } catch {
      /* Not JSON; keep the status alone. */
    }
    throw new XrpcError(res.status, body.error, body.message ?? `${nsid} failed (${res.status})`)
  }
  return res.json() as Promise<T>
}

export type Api = ReturnType<typeof makeApi>

export function makeApi(session: OAuthSession) {
  return {
    did: session.did,
    timeline: (cursor?: string, signal?: AbortSignal) =>
      get<{feed: FeedItem[]; cursor?: string}>(session, 'app.bsky.feed.getTimeline', {limit: 30, cursor}, signal),
    thread: (uri: string, signal?: AbortSignal) =>
      get<{thread: ThreadNode}>(session, 'app.bsky.feed.getPostThread', {uri, depth: 6, parentHeight: 40}, signal),
    profile: (actor: string, signal?: AbortSignal) =>
      get<ProfileDetailed>(session, 'app.bsky.actor.getProfile', {actor}, signal),
    authorFeed: (actor: string, filter: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      get<{feed: FeedItem[]; cursor?: string}>(
        session,
        'app.bsky.feed.getAuthorFeed',
        {actor, limit, cursor, filter, includePins: filter === 'posts_and_author_threads' ? 'true' : undefined},
        signal,
      ),
    /** Only the viewer's own likes can be read. */
    actorLikes: (actor: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      get<{feed: FeedItem[]; cursor?: string}>(session, 'app.bsky.feed.getActorLikes', {actor, limit, cursor}, signal),
    preferences: (signal?: AbortSignal) =>
      get<{preferences: Array<{$type: string; [k: string]: unknown}>}>(
        session,
        'app.bsky.actor.getPreferences',
        {},
        signal,
        false,
      ),
    feed: (feed: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      get<{feed: FeedItem[]; cursor?: string}>(session, 'app.bsky.feed.getFeed', {feed, limit, cursor}, signal),
    listFeed: (list: string, cursor?: string, limit = 30, signal?: AbortSignal) =>
      get<{feed: FeedItem[]; cursor?: string}>(session, 'app.bsky.feed.getListFeed', {list, limit, cursor}, signal),
    feedGenerators: (feeds: string[], signal?: AbortSignal) =>
      get<{feeds: FeedGeneratorView[]}>(session, 'app.bsky.feed.getFeedGenerators', {feeds}, signal),
    list: (list: string, signal?: AbortSignal) =>
      get<{list: ListView}>(session, 'app.bsky.graph.getList', {list, limit: 1}, signal),
  }
}
