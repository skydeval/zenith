/*
 * Hidden posts in Following (Umbrae design §6.2). prism's `getFeed`, with no
 * group named, answers the hidden posts and reposts of every group the
 * reader reads, newest first; they are merged into Following by time.
 *
 * Built as the restored-posts merge is (`refract/timeline.ts`), and wrapped
 * outside it:
 * - **Stock barely waits.** The items live in a per-account store in memory,
 *   pre-warmed at start and on foreground (`UmbraeHost`). A page takes what
 *   the store holds when the inner page answers; a fetch from the top starts
 *   a head read. Only a cold store (after a reload or sign-in) waits for it,
 *   at most `COLD_WAIT_MS` past the inner page; if it lands later, Following
 *   fetches its top again (`onHiddenTimelineLanded`), so a reload always
 *   brings the hidden posts back.
 * - **Windows.** Each page takes the store items whose time falls in its own
 *   window, deduped against its rows, inserted by time above the first older
 *   row (never below the Discover marker). The window runs from the page's
 *   last own row up to the bound the page above handed on. Stock cursors are
 *   never changed, except on an empty `since` page carrying only store items.
 * - **The peek** reports the newer of the inner peek and the store's newest.
 * - **Never persisted** (design §6.3), and cleared on an account switch.
 *
 * prism's cursors are sealed, so the store's floor is the oldest row it
 * holds. A cursor prism no longer opens (`InvalidCursor`) ends the read below.
 *
 * **Hidden follows** (Umbrae v0.4.2): the public posts and reposts of
 * accounts followed privately come from prism's `getFollowingTimeline`
 * (`followed-feeds.ts`), a second source beside the hidden feed, its top
 * read with it and merged when it lands, so a cold page never waits on it.
 * The store is complete down to the highest floor of the sources with more
 * to read; reading further down takes the source that holds the least
 * first. An unfollowed account's posts leave with the next top read.
 */

import {type Client} from '@atproto/lex'

import {FALLBACK_MARKER_POST} from '#/features/followingV2/home/api/home'
import {
  type FeedAPI,
  type FeedAPIResponse,
  type FeedSource,
} from '#/features/followingV2/home/api/types'
import {feedSortTime} from '#/features/followingV2/home/queries/followingSnapshot'
import {decodeMergeStart} from '#/horizon/private/feed/cursor'
import {feedItemKey} from '#/horizon/private/feed/merge-core'
import {
  getCurrentClients,
  getCurrentDid,
} from '#/horizon/routing/current-clients'
import {type app} from '#/lexicons'
import {fetchPostViews, toStockPostViews} from './adapt'
import {hiddenReplyRefs} from './facts'
import {FOLLOWED_PAGE_LIMIT, getHiddenFollowingTimeline} from './followed-feeds'
import {prismServesUmbrae, umbraeReadable} from './gate'
import {isHiddenPostUri} from './post-uri'
import {getHiddenFeed, type HiddenFeedItem, isInvalidCursor} from './read'

type FeedViewPost = app.bsky.feed.defs.FeedViewPost

/** Items asked per `getFeed` page. */
export const HIDDEN_TIMELINE_PAGE_LIMIT = 30

/** How long a head read is shared. */
const HEAD_TTL_MS = 15_000

/** How long the peek waits for the head read past the inner peek. */
const PEEK_WAIT_MS = 500

/**
 * How long a cold top page (after a reload or sign-in, nothing in memory)
 * waits for the head read past the inner page. Past it the page is served
 * and Following fetches its top again when the head lands.
 */
export const COLD_WAIT_MS = 1500

/** A read further down starts when a window comes this close to the floor. */
const FETCH_AHEAD_ITEMS = 10

/** The most bounds kept per registry. */
const REGISTRY_MAX = 500

/**
 * The store's sources: prism's hidden feed, and the public posts of the
 * accounts followed privately.
 */
const HIDDEN_SOURCE = 'hidden'
const FOLLOWED_SOURCE = 'followed'

/** Sources read further down at once. */
const AHEAD_SOURCES = 2

type Entry = {item: FeedViewPost; key: string; time: number; source: string}

type Source = {
  /** The source's cursor below what the store holds; none once it's all. */
  cursor: string | undefined
  /** The time the source is held down to: `-Infinity` once it's all. */
  floor: number
}

type Store = {
  did: string
  entries: Map<string, Entry>
  loaded: boolean
  sources: Map<string, Source>
  head?: {promise: Promise<void>; settledAt?: number}
  ahead?: Promise<void>
  uppers: Map<string, number>
  extents: Map<string, number>
  /** A cold top page was served before the first head read landed. */
  missedCold?: boolean
}

let store: Store | undefined

function storeFor(did: string): Store {
  if (store?.did !== did) {
    store = {
      did,
      entries: new Map(),
      loaded: false,
      sources: new Map(),
      uppers: new Map(),
      extents: new Map(),
    }
  }
  return store
}

/** Whether any source has more below what the store holds. */
function hasMore(s: Store): boolean {
  for (const source of s.sources.values()) if (source.cursor) return true
  return false
}

/**
 * The time the store is complete down to: the highest floor of the sources
 * with more to read (`-Infinity` once every source is held whole).
 */
function storeFloor(s: Store): number {
  let floor = -Infinity
  for (const source of s.sources.values()) {
    if (source.cursor) floor = Math.max(floor, source.floor)
  }
  return floor
}

/** Forget the store (sign-out, account switch, tests). */
export function resetHiddenTimeline() {
  store = undefined
}

function rowTime(item: FeedViewPost): number {
  const time = feedSortTime(item)
  return Number.isNaN(time) ? 0 : time
}

function isMarker(item: FeedViewPost) {
  return item.post.uri === FALLBACK_MARKER_POST.post.uri
}

function boundaryKey(start: string): string {
  try {
    return decodeMergeStart(start)?.pub ?? start
  } catch {
    return start
  }
}

function remember(
  map: Map<string, number>,
  key: string,
  value: number,
  pick: (a: number, b: number) => number,
) {
  const known = map.get(key)
  map.delete(key)
  map.set(key, known === undefined ? value : pick(known, value))
  for (const old of map.keys()) {
    if (map.size <= REGISTRY_MAX) break
    map.delete(old)
  }
}

type Page = {feed: FeedViewPost[]; cursor: string | undefined}

function floorOf(page: Page): number {
  if (!page.cursor) return -Infinity
  return page.feed.length ? Math.min(...page.feed.map(rowTime)) : Infinity
}

function toEntry(item: FeedViewPost, source: string): Entry | undefined {
  if (typeof item?.post?.uri !== 'string') return undefined
  return {item, key: feedItemKey(item), time: rowTime(item), source}
}

/** One page of the reader's hidden posts and reposts, as feed rows. */
async function readPage(
  did: string,
  cursor: string | undefined,
): Promise<Page> {
  const clients = getCurrentClients()
  /*
   * Not readable yet (clients not current, or the grant not found yet):
   * a failure, not an empty page, so the store isn't taken as loaded and the
   * next read tries again.
   */
  if (!clients || clients.did !== did) throw new Error('Not current')
  if (!(await umbraeReadable(did, clients.pdsClient))) {
    throw new Error('Not granted')
  }
  let page
  try {
    page = await getHiddenFeed(clients.pdsClient, {
      ...(cursor ? {cursor} : {}),
      limit: HIDDEN_TIMELINE_PAGE_LIMIT,
    })
  } catch (error) {
    // A sealed cursor prism no longer opens: nothing more below.
    if (cursor && isInvalidCursor(error)) return {feed: [], cursor: undefined}
    throw error
  }
  return {feed: await hiddenFeedRows(clients, page.items), cursor: page.cursor}
}

/** One page of the public posts of accounts the reader follows privately. */
async function readFollowedPage(
  did: string,
  cursor: string | undefined,
): Promise<Page> {
  const clients = getCurrentClients()
  if (!clients || clients.did !== did) throw new Error('Not current')
  if (!(await umbraeReadable(did, clients.pdsClient))) {
    throw new Error('Not granted')
  }
  try {
    const page = await getHiddenFollowingTimeline(clients.pdsClient, {
      limit: FOLLOWED_PAGE_LIMIT,
      ...(cursor ? {cursor} : {}),
    })
    return {feed: page.feed, cursor: page.cursor}
  } catch (error) {
    if (cursor && isInvalidCursor(error)) return {feed: [], cursor: undefined}
    throw error
  }
}

/**
 * Hidden feed items as stock feed rows: each post adapted to the stock view,
 * a reply with its parent and root (as stock feeds show them above it), and
 * a repost with its stock reason.
 */
export async function hiddenFeedRows(
  clients: {pdsClient: Client; appviewClient: Client},
  items: HiddenFeedItem[],
): Promise<FeedViewPost[]> {
  const posts = await toStockPostViews(
    clients.pdsClient,
    clients.appviewClient,
    items.map(item => item.post),
  )
  const refs = posts.map(post => hiddenReplyRefs(post.uri))
  const contextUris = [
    ...new Set(
      refs.flatMap(ref => (ref ? [ref.parent.uri, ref.root.uri] : [])),
    ),
  ]
  const context = contextUris.length
    ? await fetchPostViews(
        clients.pdsClient,
        clients.appviewClient,
        contextUris,
      ).catch(() => new Map<string, app.bsky.feed.defs.PostView>())
    : new Map<string, app.bsky.feed.defs.PostView>()
  const viewOrMissing = (uri: string) =>
    context.get(uri) ?? {
      $type: 'app.bsky.feed.defs#notFoundPost',
      uri,
      notFound: true,
    }
  return posts.map((post, i): FeedViewPost => {
    const reason = items[i].reason
    const ref = refs[i]
    return {
      post,
      ...(ref
        ? {
            reply: {
              root: viewOrMissing(ref.root.uri),
              parent: viewOrMissing(ref.parent.uri),
            },
          }
        : {}),
      ...(reason
        ? {
            reason: {
              $type: 'app.bsky.feed.defs#reasonRepost',
              by: {
                $type: 'app.bsky.actor.defs#profileViewBasic',
                did: reason.by.did,
                handle: reason.by.handle || 'handle.invalid',
              },
              // The repost's own address, for "Report repost".
              uri: reason.uri,
              indexedAt: reason.indexedAt,
            },
          }
        : {}),
    } as FeedViewPost
  })
}

function dropSource(s: Store, source: string) {
  for (const [key, entry] of s.entries) {
    if (entry.source === source) s.entries.delete(key)
  }
  s.sources.delete(source)
}

/** A source's top page into the store, replacing what it held above its floor. */
function mergeHead(s: Store, source: string, page: Page) {
  const floor = floorOf(page)
  const entries = page.feed.flatMap(item => toEntry(item, source) ?? [])
  const held = s.sources.get(source)
  let newest = -Infinity
  let count = 0
  for (const entry of s.entries.values()) {
    if (entry.source !== source) continue
    newest = Math.max(newest, entry.time)
    count++
  }
  if (!held || (floor > newest && count > 0)) {
    // First read, or a gap above what was held: start the source over.
    dropSource(s, source)
    for (const entry of entries) s.entries.set(entry.key, entry)
    s.sources.set(source, {cursor: page.cursor, floor})
  } else {
    const listed = new Set(entries.map(entry => entry.key))
    for (const [key, entry] of s.entries) {
      if (entry.source === source && entry.time >= floor && !listed.has(key)) {
        s.entries.delete(key)
      }
    }
    for (const entry of entries) s.entries.set(entry.key, entry)
    if (floor <= held.floor) {
      held.floor = floor
      held.cursor = page.cursor
    }
  }
}

function readHead(s: Store): Promise<void> {
  const memo = s.head
  if (
    memo &&
    (memo.settledAt === undefined || Date.now() - memo.settledAt < HEAD_TTL_MS)
  ) {
    return memo.promise
  }
  /*
   * The hidden-followed accounts' posts are read beside the hidden feed and
   * merged when they land, so a cold page never waits on them. The first
   * time some land after Following was served, Following fetches its top
   * again.
   */
  const followed = readFollowedPage(s.did, undefined).catch(() => undefined)
  const entry: {promise: Promise<void>; settledAt?: number} = {
    promise: readPage(s.did, undefined).then(page => {
      if (store !== s) return
      mergeHead(s, HIDDEN_SOURCE, page)
      s.loaded = true
      // A cold Following page went out without them: have it fetch again
      if (s.missedCold) {
        s.missedCold = false
        if (s.entries.size > 0) landedListeners.forEach(listener => listener())
      }
    }),
  }
  void Promise.all([followed, entry.promise.catch(() => {})]).then(([page]) => {
    if (store !== s || !page || !s.loaded) return
    const first = !s.sources.has(FOLLOWED_SOURCE)
    mergeHead(s, FOLLOWED_SOURCE, page)
    if (first && page.feed.length > 0) {
      landedListeners.forEach(listener => listener())
    }
  })
  entry.promise.then(
    () => {
      entry.settledAt = Date.now()
    },
    () => {
      if (s.head === entry) s.head = undefined
    },
  )
  s.head = entry
  return entry.promise
}

/** The next page below what a source holds. */
function readSourcePage(s: Store, source: string, cursor: string) {
  return source === HIDDEN_SOURCE
    ? readPage(s.did, cursor)
    : readFollowedPage(s.did, cursor)
}

/**
 * Read further down the sources that hold the least (the highest floors),
 * a few at once, so the store's floor moves down.
 */
function fetchAhead(s: Store) {
  if (s.ahead || !s.loaded || !hasMore(s)) return
  const due = [...s.sources.entries()]
    .filter(([, source]) => source.cursor)
    .sort(([, a], [, b]) => b.floor - a.floor)
    .slice(0, AHEAD_SOURCES)
  s.ahead = Promise.all(
    due.map(([id, source]) => {
      const cursor = source.cursor!
      return readSourcePage(s, id, cursor)
        .then(page => {
          const held = s.sources.get(id)
          if (store !== s || held?.cursor !== cursor) return
          for (const item of page.feed) {
            const entry = toEntry(item, id)
            if (entry) s.entries.set(entry.key, entry)
          }
          held.cursor = page.cursor
          held.floor = floorOf(page)
        })
        .catch(() => {})
    }),
  )
    .then(() => {})
    .finally(() => {
      if (store === s) s.ahead = undefined
    })
}

function windowOf(s: Store, lower: number, upper: number): Entry[] {
  return Array.from(s.entries.values())
    .filter(entry => entry.time > lower && entry.time <= upper)
    .sort((a, b) => b.time - a.time)
}

function insertByTime(feed: FeedViewPost[], items: Entry[]): FeedViewPost[] {
  const out = [...feed]
  for (const entry of items) {
    let marker = out.findIndex(isMarker)
    if (marker === -1) marker = out.length
    let at = out.findIndex(
      (row, index) => index < marker && rowTime(row) < entry.time,
    )
    if (at === -1) at = marker
    out.splice(at, 0, entry.item)
  }
  return out
}

type FetchParams = Parameters<FeedAPI['fetch']>[0]

function place(
  s: Store,
  {cursor, since}: FetchParams,
  res: FeedAPIResponse,
): FeedAPIResponse {
  const markerAt = res.feed.findIndex(isMarker)
  const own = markerAt === -1 ? res.feed : res.feed.slice(0, markerAt)
  const times = own.map(rowTime)
  const ownFirst = times.length ? Math.max(...times) : undefined
  const ownLast = times.length ? Math.min(...times) : undefined
  const ended = !res.cursor || markerAt !== -1
  const more = hasMore(s)
  const floor = storeFloor(s)
  const covered = !s.loaded ? Infinity : more ? floor : -Infinity

  let lower: number | undefined
  let upper: number
  let handsOn = true
  if (since !== undefined) {
    handsOn = false
    upper = Infinity
    const exhausted = res.cursor === undefined || res.cursor === since
    lower = exhausted ? (s.extents.get(boundaryKey(since)) ?? ownLast) : ownLast
  } else {
    upper =
      cursor === undefined
        ? Infinity
        : (s.uppers.get(cursor) ?? ownFirst ?? -Infinity)
    lower = ended ? -Infinity : ownLast
  }

  let taken: Entry[] = []
  let handed = lower ?? upper
  if (lower !== undefined) {
    const present = new Set(res.feed.map(feedItemKey))
    taken = windowOf(s, lower, upper).filter(entry => !present.has(entry.key))
    if (handsOn && covered > lower) handed = Math.min(covered, upper)
    const nearFloor =
      covered > lower || windowOf(s, floor, lower).length < FETCH_AHEAD_ITEMS
    if (more && nearFloor) fetchAhead(s)
  }

  let out: FeedAPIResponse = res
  if (taken.length > 0) {
    if (since !== undefined && own.length === 0 && markerAt === -1) {
      out = {
        ...res,
        feed: taken.map(entry => entry.item),
        cursor: res.cursor ?? since,
        startCursor: res.startCursor ?? since,
      }
    } else {
      out = {...res, feed: insertByTime(res.feed, taken)}
    }
  }

  if (out.cursor && out.cursor !== since && !ended) {
    remember(s.uppers, out.cursor, handed, Math.max)
  }
  if (out.startCursor) {
    const rows = out.feed.filter(row => !isMarker(row)).map(rowTime)
    const extent = rows.length ? Math.max(...rows) : lower
    if (extent !== undefined && Number.isFinite(extent)) {
      remember(s.extents, boundaryKey(out.startCursor), extent, Math.min)
    }
  }
  return out
}

const landedListeners = new Set<() => void>()

/**
 * Listen for hidden posts arriving after a cold Following page was served
 * without them, so Following can fetch its top again and take them in.
 * Returns the unsubscribe function.
 */
export function onHiddenTimelineLanded(listener: () => void) {
  landedListeners.add(listener)
  return () => {
    landedListeners.delete(listener)
  }
}

function settleWithin(promise: Promise<unknown>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise.catch(() => {}),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

class HiddenTimelineFeedAPI implements FeedAPI {
  constructor(
    private readonly inner: FeedAPI,
    private readonly did: string,
  ) {}

  async peekLatest(opts?: {
    source?: FeedSource
    isCurrent?: (item: FeedViewPost) => boolean
  }) {
    if (opts?.source === 'discover') return this.inner.peekLatest(opts)
    const s = storeFor(this.did)
    const head = readHead(s)
    head.catch(() => {})
    const pub = await this.inner.peekLatest(opts)
    if (
      pub &&
      opts?.isCurrent &&
      !opts.isCurrent(pub) &&
      !isHiddenPostUri(pub.post.uri)
    ) {
      // Other posts already differ, so the check fetches anyway.
      return pub
    }
    await settleWithin(head, PEEK_WAIT_MS)
    if (store !== s) return pub
    let newest: Entry | undefined
    for (const entry of s.entries.values()) {
      if (!newest || entry.time > newest.time) newest = entry
    }
    if (!newest) return pub
    return !pub || newest.time > rowTime(pub) ? newest.item : pub
  }

  async fetch(params: FetchParams): Promise<FeedAPIResponse> {
    if (params.source === 'discover') return this.inner.fetch(params)
    const s = storeFor(this.did)
    const top = params.cursor === undefined && params.since === undefined
    const head = top ? readHead(s) : undefined
    head?.catch(() => {})
    // A cold store (a reload, a sign-in): nothing in memory yet
    const cold = top && !s.loaded
    const res = await this.inner.fetch(params)
    if (store !== s) return res
    if (cold && head) {
      await settleWithin(head, COLD_WAIT_MS)
      if (store !== s) return res
      // Served without them: the first head read to land brings them in
      if (!s.loaded) s.missedCold = true
    }
    return place(s, params, res)
  }
}

/** Whether the signed-in reader's Following gets hidden posts. */
function hiddenTimelineActive(did: string | undefined): did is string {
  return !!did && prismServesUmbrae(did)
}

/**
 * Start a head read for the signed-in reader (start and foreground), so the
 * first Following page finds the store warm. Never throws.
 */
export function prewarmHiddenTimeline() {
  const did = getCurrentDid()
  if (!hiddenTimelineActive(did)) return
  readHead(storeFor(did)).catch(() => {})
}

/**
 * The Following API with the reader's hidden posts merged in; any other
 * feed, or a reader without hidden posts, as it is.
 */
export function withHiddenTimeline(feedDesc: string, api: FeedAPI): FeedAPI {
  if (feedDesc !== 'following') return api
  const did = getCurrentDid()
  if (!hiddenTimelineActive(did)) return api
  return new HiddenTimelineFeedAPI(api, did)
}
