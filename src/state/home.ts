import {createRoot} from 'solid-js'

import {revealAuthorFeed, revealPrivateAuthorFeed} from '../horizon/reveal-reads'
import {toFeedViewPosts} from '#/horizon/private/adapt/feed-view'
import {noteShownAcrossBlock} from '#/horizon/thread-lens/public-views'
import type {Api} from '../api'
import type {Bridge} from '../horizon/bridge'
import {profileTabDesc, type ProfileTab, wrappedFeed} from '../horizon/feeds'
import {tuneFollowing} from '../lib/feed-tuning'
import {accountPrefs} from './account-prefs'
import type {FeedItem} from '../types'
import {createFeed, type Feed, type FeedPage} from './feed'
import {canReadPrivate, privateAuthorPage} from '../horizon/private-reading'
import {settings} from './settings'

/*
 * Feeds are created outside any component, so their posts and scroll
 * position outlive the screens that show them.
 *
 * Every feed runs through the core kryphocron wrapping. Its cursors encode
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
    /* Threads already shown on earlier pages; starts again with the first page. */
    const seenRoots = new Set<string>()
    return createFeed(async (cursor, opts) => {
      /* A peek for new posts has its own threads seen, so the pages further down keep theirs. */
      const roots = opts?.peek ? new Set<string>() : seenRoots
      if (!cursor) roots.clear()
      const page = await api.fetch({cursor, limit: 30})
      const prefs = accountPrefs()?.feedViewPrefs.home ?? {}
      const feed = tuneFollowing(page.feed as unknown as FeedItem[], prefs, bridge.clients.did, roots)
      return {feed, cursor: page.cursor, fetched: page.feed.length}
    })
  })
}

/** After moderation changes (Bluesky's labeler on or off): read every shown feed again. */
export function reloadAllFeeds() {
  for (const f of feeds.values()) f.reload()
}

/** After the Following preferences change: load the Following feed again with them. */
export function refreshHomeFeeds() {
  for (const [key, f] of feeds) if (key.startsWith('following:')) void f.refresh()
}

/*
 * A Private account you may read: its posts come from its app first, then
 * whatever it still has in public. The cursor says which ("p:" or "s:").
 */
async function authorPage(did: string, filter: string, cursor: string | undefined, stock: () => Promise<FeedPage>): Promise<FeedPage> {
  if (cursor?.startsWith('s:') || !(await canReadPrivate(did))) return stock()
  const page = await privateAuthorPage(did, filter, cursor?.startsWith('p:') ? cursor.slice(2) : undefined)
  if (page.cursor) return {feed: page.feed, cursor: `p:${page.cursor}`}
  /* Its own posts are all read: its public ones (any that stayed) follow. */
  const rest = await stock().catch((): FeedPage => ({feed: []}))
  const seen = new Set(page.feed.map((i) => i.post.uri))
  return {feed: [...page.feed, ...rest.feed.filter((i) => !seen.has(i.post.uri))], ...(rest.cursor ? {cursor: `s:${rest.cursor}`} : {})}
}

/** Reveal (Cairn-Mod): a revealed profile's tab, read through the reveal reads (as a signed-out reader sees it). */
export function revealProfileFeed(pdsClient: Parameters<typeof revealAuthorFeed>[0], did: string, tab: ProfileTab) {
  const filter = profileTabDesc(did, tab).split('|')[2]!
  return cachedFeed(`reveal|${did}|${filter}`, () =>
    createFeed(async (cursor) => {
      const page = await revealAuthorFeed(pdsClient, did, cursor, filter)
      noteAcrossBlock(page.feed, did)
      return {feed: page.feed as never, cursor: page.cursor}
    }),
  )
}

/*
 * The revealed account's own posts in its tabs are read-only, as in a
 * revealed thread. Posts by others that it reposted are not: the block is
 * with the account, not with them.
 */
function noteAcrossBlock(items: unknown[], did: string) {
  for (const it of items as {post?: {uri?: string; author?: {did?: string}}}[]) {
    if (it.post?.uri && it.post.author?.did === did) noteShownAcrossBlock(it.post.uri)
  }
}

/** A revealed profile's Kryphocron tab: its kryphocron posts as you'd see them without the block. Needs the reader's own kryphocron access. */
export function revealKryphocronFeed(bridge: Bridge, did: string) {
  return cachedFeed(`reveal|${did}|kryphocron`, () =>
    createFeed(async (cursor) => {
      const source = bridge.source()
      if (!source) return {feed: []}
      const page = await revealPrivateAuthorFeed(bridge.clients.pdsClient, did, cursor)
      const feed = (await toFeedViewPosts(page.feed.map((view) => ({view})), source)) as FeedItem[]
      noteAcrossBlock(feed, did)
      return {feed, cursor: page.cursor}
    }),
  )
}

export function profileFeed(api: Api, bridge: Bridge, did: string, tab: ProfileTab) {
  const desc = profileTabDesc(did, tab)
  return cachedFeed(`${desc}:${mode(bridge)}`, () =>
    createFeed(
      wrappedFeed(bridge, desc, (cursor, limit, signal) => {
        if (tab === 'likes') return api.actorLikes(did, cursor, limit, signal)
        if (tab === 'kryphocron' || tab === 'hidden') return Promise.resolve({feed: []})
        const filter = desc.split('|')[2]!
        return authorPage(did, filter, cursor, () => api.authorFeed(did, filter, cursor?.startsWith('s:') ? cursor.slice(2) : cursor, limit, signal))
      }),
    ),
  )
}

/*
 * Custom feeds keep only posts in the languages you read, like the
 * preferredLangOnly tuner; if that would empty a page, the page is kept
 * whole. The language detector loads with the first custom feed.
 */
let langCheck: Promise<typeof import('#/locale/helpers').isPostInLanguage> | undefined
async function inPreferredLanguages(page: FeedPage): Promise<FeedPage> {
  const langs = settings.languages.contentLanguages
  if (!langs.length) return page
  langCheck ??= import('#/locale/helpers').then((m) => m.isPostInLanguage)
  const isIn = await langCheck
  const kept = page.feed.filter((it) => isIn(it.post as never, langs))
  return kept.length ? {...page, feed: kept, fetched: page.fetched ?? page.feed.length} : page
}

export function generatorFeed(api: Api, bridge: Bridge, uri: string) {
  const desc = `feedgen|${uri}`
  return cachedFeed(`${desc}:${mode(bridge)}`, () => {
    /* Each post keeps the page's request id, which feed feedback sends back. */
    const fetchPage = wrappedFeed(bridge, desc, async (cursor, limit, signal) => {
      const page = (await api.feed(uri, cursor, limit, signal)) as Awaited<ReturnType<typeof api.feed>> & {reqId?: string}
      return page.reqId ? {...page, feed: page.feed.map((item) => ({...item, reqId: page.reqId}))} : page
    })
    return createFeed(async (cursor) => inPreferredLanguages(await fetchPage(cursor)))
  })
}

export function listFeed(api: Api, bridge: Bridge, uri: string) {
  const desc = `list|${uri}`
  return cachedFeed(`${desc}:${mode(bridge)}`, () =>
    createFeed(wrappedFeed(bridge, desc, (cursor, limit, signal) => api.listFeed(uri, cursor, limit, signal))),
  )
}
