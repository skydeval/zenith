import type {OAuthSession} from './auth'
import type {FeedItem, ProfileDetailed, ThreadNode} from './types'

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

type Params = Record<string, string | number | undefined>

async function get<T>(session: OAuthSession, nsid: string, params: Params, signal?: AbortSignal): Promise<T> {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v))
  const res = await session.fetchHandler(`/xrpc/${nsid}?${qs}`, {
    headers: {'atproto-proxy': APPVIEW},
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
    authorFeed: (actor: string, cursor?: string, signal?: AbortSignal) =>
      get<{feed: FeedItem[]; cursor?: string}>(
        session,
        'app.bsky.feed.getAuthorFeed',
        {actor, limit: 30, cursor, filter: 'posts_and_author_threads'},
        signal,
      ),
  }
}
