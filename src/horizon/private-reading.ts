/*
 * Reading a Private account's posts, for the people its rules let in (and
 * its owner). Its app serves them raw (tools.umbrae.private.*): the record
 * as stored and its author's DID, nothing else. Here they become ordinary
 * post views: the author's profile from the AppView, pictures and videos
 * through the app's getBlob (as object URLs, kept per CID), quotes read
 * where they live, and counts and your own like and repost from the post's
 * interactions.
 */

import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {
  getPrivateBlob,
  getPrivateDeclaration,
  getPrivateRecords,
  getPrivateTimeline,
  getPrivateUnreadCount,
  listPrivateNotifications,
  updatePrivateSeen,
  listOwnPrivateNotifications,
  listPrivateInteractions,
  listPrivateRecords,
  type PrivateRecordView,
} from '#/horizon/umbrae/private-account'
import {app} from '../lexicons'
import type {EmbedView, EmbeddedRecord, FeedItem, PostRecord, PostView, ProfileBasic} from '../types'

const POST = 'app.bsky.feed.post'
const REPOST = 'app.bsky.feed.repost'
const LIKE = 'app.bsky.feed.like'

type Clients = NonNullable<ReturnType<typeof getCurrentClients>>
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

/** A Private account's space: `at:space/{owner}/tools.umbrae.private/self`. */
const PRIVATE_SPACE = /^at:space\/(did:[^/]+)\/tools\.umbrae\.private\/self\//

/** Whether `uri` is a record in a Private account's space. */
export function isPrivateSpaceUri(uri: string | undefined): boolean {
  return !!uri && PRIVATE_SPACE.test(uri)
}

/** The account whose app serves `uri`: a Private space's owner, or an `at://` address's repo. */
export function ownerOf(uri: string): string | undefined {
  return PRIVATE_SPACE.exec(uri)?.[1] ?? /^at:\/\/(did:[^/]+)\//.exec(uri)?.[1]
}

/* ---- Whether you can read someone's Private account ---- */

const readable = new Map<string, Promise<boolean>>()

/** Whether `did` is a Private account you may read (yours, or its rules let you in). Kept a few minutes. */
export function canReadPrivate(did: string): Promise<boolean> {
  const c = getCurrentClients()
  if (!c?.did) return Promise.resolve(false)
  const key = `${c.did} ${did}`
  let hit = readable.get(key)
  if (!hit) {
    hit = (async () => {
      if (!(await getPrivateDeclaration(did).catch(() => undefined))) return false
      if (did === c.did) return true
      const {accessTo} = await import('../state/private-account')
      const {access} = await accessTo(did).catch(() => ({access: 'none' as const}))
      return access === 'owner' || access === 'allowed'
    })().catch(() => false)
    readable.set(key, hit)
    setTimeout(() => readable.delete(key), 5 * 60_000)
  }
  return hit
}

/** Forget what's known of `did`'s Private account, after a follow request is approved or withdrawn. */
export function forgetPrivateAccess(did: string) {
  for (const key of readable.keys()) if (key.endsWith(` ${did}`)) readable.delete(key)
}

/* ---- Pieces: profiles, blobs, records ---- */

const profiles = new Map<string, ProfileBasic>()

async function profilesOf(c: Clients, dids: string[]): Promise<Map<string, ProfileBasic>> {
  const want = [...new Set(dids)].filter((d) => !profiles.has(d))
  for (let i = 0; i < want.length; i += 25) {
    try {
      const r = (await c.appviewClient.call(app.bsky.actor.getProfiles, {actors: want.slice(i, i + 25)} as never)) as unknown as {profiles: ProfileBasic[]}
      for (const p of r.profiles) profiles.set(p.did, p)
    } catch {
      /* Shown by handle-less DID; read again next time. */
    }
  }
  return new Map(dids.map((d) => [d, profiles.get(d) ?? {did: d, handle: 'handle.invalid'}]))
}

const blobs = new Map<string, Promise<string | undefined>>()

/** An object URL for a blob of `owner`'s, read through its app once per CID. */
function blobUrl(c: Clients, owner: string, blob: unknown): Promise<string | undefined> {
  const ref = isObj(blob) ? blob.ref : undefined
  const cid = isObj(ref) ? str(ref.$link) : isObj(blob) ? str(blob.cid) : undefined
  if (!cid) return Promise.resolve(undefined)
  const key = `${owner} ${cid}`
  let hit = blobs.get(key)
  if (!hit) {
    hit = getPrivateBlob(c.pdsClient, owner, cid).then(
      ({bytes, type}) => URL.createObjectURL(new Blob([bytes], {type: type || (isObj(blob) ? str(blob.mimeType) : undefined) || 'application/octet-stream'})),
      () => {
        blobs.delete(key)
        return undefined
      },
    )
    blobs.set(key, hit)
  }
  return hit
}

/** Public posts by address, as the AppView has them. */
async function publicPosts(c: Clients, uris: string[]): Promise<Map<string, PostView>> {
  const out = new Map<string, PostView>()
  const want = [...new Set(uris)]
  for (let i = 0; i < want.length; i += 25) {
    try {
      const r = (await c.appviewClient.call(app.bsky.feed.getPosts, {uris: want.slice(i, i + 25)} as never)) as unknown as {posts: PostView[]}
      for (const p of r.posts) out.set(p.uri, p)
    } catch {
      /* Left out: shown as not found. */
    }
  }
  return out
}

/** Records of Private accounts by address, grouped by owner; what you may not see is left out. */
async function privateRecords(c: Clients, uris: string[]): Promise<Map<string, PrivateRecordView>> {
  const out = new Map<string, PrivateRecordView>()
  const byOwner = new Map<string, string[]>()
  for (const uri of new Set(uris)) {
    const owner = ownerOf(uri)
    if (owner) byOwner.set(owner, [...(byOwner.get(owner) ?? []), uri])
  }
  await Promise.all(
    [...byOwner].map(async ([owner, list]) => {
      if (!(await canReadPrivate(owner))) return
      for (let i = 0; i < list.length; i += 25) {
        try {
          for (const r of await getPrivateRecords(c.pdsClient, owner, list.slice(i, i + 25))) out.set(r.uri, r)
        } catch {
          /* Left out. */
        }
      }
    }),
  )
  return out
}

/** Posts by address wherever they live: public ones from the AppView, the rest from their Private account's app. */
async function postsAnywhere(c: Clients, uris: string[]): Promise<Map<string, PostView>> {
  const found = await publicPosts(c, uris)
  const rest = uris.filter((u) => !found.has(u))
  if (rest.length) {
    const raw = await privateRecords(c, rest)
    for (const view of await toPostViews(c, [...raw.values()], {quotes: false})) found.set(view.uri, view)
  }
  return found
}

/* ---- Embeds ---- */

async function mediaView(c: Clients, owner: string, e: Obj): Promise<EmbedView | undefined> {
  if (e.$type === 'app.bsky.embed.images' && Array.isArray(e.images)) {
    const images = await Promise.all(
      e.images.filter(isObj).map(async (img) => {
        const url = await blobUrl(c, owner, img.image)
        return url ? {thumb: url, fullsize: url, alt: str(img.alt) ?? '', ...(isObj(img.aspectRatio) ? {aspectRatio: img.aspectRatio as {width: number; height: number}} : {})} : undefined
      }),
    )
    const shown = images.filter((i) => !!i)
    return shown.length ? {$type: 'app.bsky.embed.images#view', images: shown} : undefined
  }
  if (e.$type === 'app.bsky.embed.video') {
    const url = await blobUrl(c, owner, e.video)
    return url
      ? {$type: 'app.bsky.embed.video#view', playlist: url, ...(str(e.alt) ? {alt: str(e.alt)} : {}), ...(isObj(e.aspectRatio) ? {aspectRatio: e.aspectRatio as {width: number; height: number}} : {})}
      : undefined
  }
  if (e.$type === 'app.bsky.embed.external' && isObj(e.external)) {
    const x = e.external
    const thumb = x.thumb ? await blobUrl(c, owner, x.thumb) : undefined
    return {$type: 'app.bsky.embed.external#view', external: {uri: str(x.uri) ?? '', title: str(x.title) ?? '', description: str(x.description) ?? '', ...(thumb ? {thumb} : {})}}
  }
  return undefined
}

function quotedUri(e: Obj): string | undefined {
  return isObj(e.record) ? str(e.record.uri) : undefined
}

function asViewRecord(p: PostView): EmbeddedRecord {
  return {
    $type: 'app.bsky.embed.record#viewRecord',
    uri: p.uri,
    cid: p.cid,
    author: p.author,
    value: p.record,
    indexedAt: p.indexedAt,
    ...(p.labels ? {labels: p.labels} : {}),
    ...(p.embed ? {embeds: [p.embed]} : {}),
  }
}

async function embedView(c: Clients, owner: string, record: Obj, quotes: Map<string, PostView> | undefined): Promise<EmbedView | undefined> {
  const e = record.embed
  if (!isObj(e)) return undefined
  const quoteOf = (uri: string): EmbeddedRecord => {
    const q = quotes?.get(uri)
    return q ? asViewRecord(q) : {$type: 'app.bsky.embed.record#viewNotFound', uri}
  }
  if (e.$type === 'app.bsky.embed.record') {
    const uri = quotedUri(e)
    return uri ? {$type: 'app.bsky.embed.record#view', record: quoteOf(uri)} : undefined
  }
  if (e.$type === 'app.bsky.embed.recordWithMedia') {
    const uri = isObj(e.record) ? quotedUri(e.record) : undefined
    const media = isObj(e.media) ? await mediaView(c, owner, e.media) : undefined
    if (!uri) return media
    const record = quoteOf(uri)
    return media ? {$type: 'app.bsky.embed.recordWithMedia#view', record: {record}, media} : {$type: 'app.bsky.embed.record#view', record}
  }
  return mediaView(c, owner, e)
}

function quoteUriOf(record: Obj): string | undefined {
  const e = record.embed
  if (!isObj(e)) return undefined
  if (e.$type === 'app.bsky.embed.record') return quotedUri(e)
  if (e.$type === 'app.bsky.embed.recordWithMedia' && isObj(e.record)) return quotedUri(e.record)
  return undefined
}

/* ---- Counts ---- */

type Counts = Pick<PostView, 'likeCount' | 'repostCount' | 'replyCount' | 'quoteCount'> & {viewer: NonNullable<PostView['viewer']>}

/** A post's counts and your like and repost, from its interactions (a few pages at most). */
async function countsOf(c: Clients, owner: string, uri: string): Promise<Counts> {
  const counts: Counts = {likeCount: 0, repostCount: 0, replyCount: 0, quoteCount: 0, viewer: {}}
  let cursor: string | undefined
  for (let page = 0; page < 4; page++) {
    const r = await listPrivateInteractions(c.pdsClient, owner, uri, cursor ? {cursor} : {})
    for (const rec of r.records) {
      const t = rec.value.$type
      if (t === LIKE) {
        counts.likeCount!++
        if (rec.author === c.did) counts.viewer.like = rec.uri
      } else if (t === REPOST) {
        counts.repostCount!++
        if (rec.author === c.did) counts.viewer.repost = rec.uri
      } else if (t === POST) {
        const reply = rec.value.reply
        if (isObj(reply) && isObj(reply.parent) && reply.parent.uri === uri) counts.replyCount!++
        else if (quoteUriOf(rec.value) === uri) counts.quoteCount!++
      }
    }
    if (!r.cursor) break
    cursor = r.cursor
  }
  return counts
}

/** Runs `fn` over `items`, a few at a time. */
async function pooled<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({length: Math.min(n, items.length)}, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i]!)
      }
    }),
  )
  return out
}

/* ---- Gates: who can reply, and quoting ---- */

type Gate = {allow?: Obj[]; hiddenReplies?: string[]; embeddingRules?: Obj[]; detachedEmbeddingUris?: string[]}
const THREADGATE = 'app.bsky.feed.threadgate'
const POSTGATE = 'app.bsky.feed.postgate'

/** A post's gate record's address in its Private space: the same key, by the post's author. */
function gateUri(postUri: string, collection: string): string | undefined {
  const m = /^(at:space\/did:[^/]+\/tools\.umbrae\.private\/self)\/(did:[^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/.exec(postUri)
  return m ? `${m[1]}/${m[2]}/${collection}/${m[3]}` : undefined
}

const gates = new Map<string, Promise<Gate | undefined>>()

/** The threadgates or postgates of Private posts, by post address (none where there isn't one). */
async function gatesOf(c: Clients, posts: string[], collection: string): Promise<Map<string, Gate>> {
  const want = [...new Set(posts)].filter((u) => gateUri(u, collection) && !gates.has(`${collection} ${u}`))
  if (want.length) {
    const read = privateRecords(c, want.map((u) => gateUri(u, collection)!))
    for (const u of want) {
      const key = `${collection} ${u}`
      gates.set(
        key,
        read.then(
          (found) => found.get(gateUri(u, collection)!)?.value as Gate | undefined,
          () => undefined,
        ),
      )
      setTimeout(() => gates.delete(key), 60_000)
    }
  }
  const out = new Map<string, Gate>()
  for (const u of new Set(posts)) {
    const g = await gates.get(`${collection} ${u}`)
    if (g) out.set(u, g)
  }
  return out
}

const relations = new Map<string, Promise<{follows: boolean; followedBy: boolean} | undefined>>()

/** Whether `who` follows `author`, and `author` follows `who` (publicly), kept a few minutes. */
function relationOf(c: Clients, author: string, who: string) {
  const key = `${author} ${who}`
  let hit = relations.get(key)
  if (!hit) {
    hit = (c.appviewClient.call(app.bsky.graph.getRelationships, {actor: author, others: [who]} as never) as Promise<unknown>).then(
      (r) => {
        const rel = (r as {relationships?: {following?: string; followedBy?: string}[]}).relationships?.[0]
        return rel ? {follows: !!rel.followedBy, followedBy: !!rel.following} : undefined
      },
      () => undefined,
    )
    relations.set(key, hit)
    setTimeout(() => relations.delete(key), 5 * 60_000)
  }
  return hit
}

const mentions = (record: Obj) =>
  (Array.isArray(record.facets) ? record.facets : []).flatMap((f) => (isObj(f) && Array.isArray(f.features) ? f.features.flatMap((x) => (isObj(x) && str(x.did) ? [str(x.did)!] : [])) : []))

/**
 * Whether `who` may reply in a thread whose root is `root`, under its
 * threadgate (none: everyone). A rule that can't be decided here (a list)
 * lets them, as public threads' undecidable rules do.
 */
async function mayReply(c: Clients, root: {uri: string; author: string; record: Obj}, gate: Gate | undefined, who: string): Promise<boolean> {
  if (!gate || gate.allow === undefined || who === root.author) return true
  for (const rule of gate.allow) {
    if (rule.$type === `${THREADGATE}#mentionRule` && mentions(root.record).includes(who)) return true
    if (rule.$type === `${THREADGATE}#listRule`) return true
    if (rule.$type === `${THREADGATE}#followerRule` && (await relationOf(c, root.author, who))?.follows) return true
    if (rule.$type === `${THREADGATE}#followingRule` && (await relationOf(c, root.author, who))?.followedBy) return true
  }
  return false
}

/** Whether a quote at `quoteUri` of a post may stand, under the quoted post's postgate. */
function mayQuote(gate: Gate | undefined, quotedAuthor: string, quoteAuthor: string, quoteUri: string): boolean {
  if (!gate || quoteAuthor === quotedAuthor) return true
  if (gate.detachedEmbeddingUris?.includes(quoteUri)) return false
  return !gate.embeddingRules?.some((r) => r.$type === `${POSTGATE}#disableRule`)
}

/** The root of the thread a post is in. */
const rootOf = (p: PostView) => p.record.reply?.root.uri ?? p.uri

/* ---- Records to post views ---- */

/**
 * Raw post records as post views. `quotes: false` leaves quotes unread
 * (a quote inside a quote); `counts: false` leaves the counts at nothing.
 */
export async function toPostViews(c: Clients, records: PrivateRecordView[], {quotes = true, counts = true}: {quotes?: boolean; counts?: boolean} = {}): Promise<PostView[]> {
  const posts = records.filter((r) => r.value.$type === POST && typeof r.value.text === 'string')
  if (!posts.length) return []
  const quoteUris = quotes ? posts.flatMap((r) => quoteUriOf(r.value) ?? []) : []
  const [authors, quoted, tallies] = await Promise.all([
    profilesOf(c, posts.map((r) => r.author)),
    quoteUris.length ? postsAnywhere(c, quoteUris) : Promise.resolve(undefined),
    counts ? pooled(posts, 4, (r) => countsOf(c, ownerOf(r.uri) ?? r.author, r.uri).catch(() => undefined)) : Promise.resolve([] as (Counts | undefined)[]),
  ])
  const views = await Promise.all(
    posts.map(async (r, i): Promise<PostView> => {
      const owner = ownerOf(r.uri) ?? r.author
      const embed = await embedView(c, owner, r.value, quoted)
      const t = tallies[i]
      return {
        uri: r.uri,
        cid: r.cid,
        author: authors.get(r.author)!,
        record: r.value as unknown as PostRecord,
        ...(embed ? {embed} : {}),
        indexedAt: str(r.value.createdAt) ?? new Date(0).toISOString(),
        likeCount: t?.likeCount ?? 0,
        repostCount: t?.repostCount ?? 0,
        replyCount: t?.replyCount ?? 0,
        quoteCount: t?.quoteCount ?? 0,
        viewer: t?.viewer ?? {},
        labels: [],
      }
    }),
  )
  return quotes ? withGates(c, views, quoted) : views
}

/**
 * Posts with their gates applied for you: replies off where the thread's
 * threadgate doesn't let you, quoting off where the post's postgate
 * doesn't, and a quote its quoted post refuses shown as removed.
 */
async function withGates(c: Clients, views: PostView[], quoted: Map<string, PostView> | undefined): Promise<PostView[]> {
  const roots = [...new Set(views.map(rootOf).filter(isPrivateSpaceUri))]
  const quotedPrivate = [...(quoted?.keys() ?? [])].filter(isPrivateSpaceUri)
  const [threadgates, postgates, rootViews] = await Promise.all([
    gatesOf(c, roots, THREADGATE),
    gatesOf(c, [...views.map((v) => v.uri), ...quotedPrivate].filter(isPrivateSpaceUri), POSTGATE),
    postsAnywhereBare(c, roots.filter((u) => !views.some((v) => v.uri === u))),
  ])
  const rootView = (u: string) => views.find((v) => v.uri === u) ?? rootViews.get(u)
  return Promise.all(
    views.map(async (v) => {
      const viewer = {...v.viewer}
      const root = rootOf(v)
      const rv = rootView(root)
      if (rv && threadgates.has(root) && !(await mayReply(c, {uri: root, author: rv.author.did, record: rv.record as unknown as Obj}, threadgates.get(root), c.did))) viewer.replyDisabled = true
      if (v.author.did !== c.did && postgates.get(v.uri)?.embeddingRules?.some((r) => r.$type === `${POSTGATE}#disableRule`)) viewer.embeddingDisabled = true
      const q = quoteUriOf(v.record as unknown as Obj)
      const qv = q ? quoted?.get(q) : undefined
      const embed = qv && !mayQuote(postgates.get(qv.uri), qv.author.did, v.author.did, v.uri) ? detached(v.embed, qv.uri) : v.embed
      return {...v, viewer, ...(embed ? {embed} : {})}
    }),
  )
}

/** An embed with its quote shown as removed by the quoted post's author. */
function detached(embed: EmbedView | undefined, uri: string): EmbedView | undefined {
  const record = {$type: 'app.bsky.embed.record#viewDetached', uri, detached: true} as EmbeddedRecord
  if (embed?.$type === 'app.bsky.embed.record#view') return {...embed, record}
  if (embed?.$type === 'app.bsky.embed.recordWithMedia#view') return {...embed, record: {record}}
  return embed
}

/** Posts by address, without their own gates or quotes read (a thread's root, for its threadgate). */
async function postsAnywhereBare(c: Clients, uris: string[]): Promise<Map<string, PostView>> {
  if (!uris.length) return new Map()
  const raw = await privateRecords(c, uris)
  return new Map((await toPostViews(c, [...raw.values()], {quotes: false, counts: false})).map((v) => [v.uri, v]))
}

/* ---- A Private account's author feed ---- */

/** The author feed filters a profile's tabs use. */
export type AuthorFilter = 'posts_no_replies' | 'posts_with_replies' | 'posts_with_media' | 'posts_with_video' | 'posts_and_author_threads' | string

function hasMedia(p: PostView, video: boolean): boolean {
  const e = p.embed
  const m = e?.$type === 'app.bsky.embed.recordWithMedia#view' ? e.media : e
  return video ? m?.$type === 'app.bsky.embed.video#view' : m?.$type === 'app.bsky.embed.images#view' || m?.$type === 'app.bsky.embed.video#view'
}

function keeps(filter: AuthorFilter, owner: string, p: PostView): boolean {
  const reply = p.record.reply
  if (filter === 'posts_with_media') return hasMedia(p, false)
  if (filter === 'posts_with_video') return hasMedia(p, true)
  if (filter === 'posts_with_replies') return true
  /* Posts: not replies, except to the owner's own threads. */
  return !reply || ownerOf(reply.root.uri) === owner
}

const createdOf = (item: FeedItem) => (item.reason as {indexedAt?: string} | undefined)?.indexedAt ?? item.post.record.createdAt ?? item.post.indexedAt

/**
 * One page of a Private account's posts (and, in Posts and Replies, its
 * reposts), newest first. The cursor carries both lists' places.
 */
export async function privateAuthorPage(owner: string, filter: AuthorFilter, cursor?: string): Promise<{feed: FeedItem[]; cursor?: string}> {
  const c = getCurrentClients()
  if (!c) return {feed: []}
  const at: {p?: string | null; r?: string | null} = cursor ? (JSON.parse(cursor) as {p?: string | null; r?: string | null}) : {}
  const withReposts = filter !== 'posts_with_media' && filter !== 'posts_with_video'
  const [posts, reposts] = await Promise.all([
    at.p === null ? undefined : listPrivateRecords(c.pdsClient, owner, POST, at.p ? {cursor: at.p} : {}),
    !withReposts || at.r === null ? undefined : listPrivateRecords(c.pdsClient, owner, REPOST, at.r ? {cursor: at.r} : {}).catch(() => undefined),
  ])
  const views = posts ? await toPostViews(c, posts.records) : []
  const items: FeedItem[] = views.filter((p) => keeps(filter, owner, p)).map((post) => ({post}))
  if (reposts?.records.length) {
    const subjects = reposts.records.flatMap((r) => (isObj(r.value.subject) && str(r.value.subject.uri) ? [{r, uri: str(r.value.subject.uri)!}] : []))
    const found = await postsAnywhere(c, subjects.map((s) => s.uri))
    const [by] = [...(await profilesOf(c, [owner])).values()]
    for (const {r, uri} of subjects) {
      const post = found.get(uri)
      if (post && by) items.push({post, reason: {$type: 'app.bsky.feed.defs#reasonRepost', by, uri: r.uri, indexedAt: str(r.value.createdAt)} as FeedItem['reason']})
    }
  }
  items.sort((a, b) => createdOf(b).localeCompare(createdOf(a)))
  const next = {p: posts ? (posts.cursor ?? null) : null, r: reposts ? (reposts.cursor ?? null) : withReposts && at.r !== null && at.r !== undefined ? at.r : null}
  return {feed: items, ...(next.p !== null || next.r !== null ? {cursor: JSON.stringify(next)} : {})}
}

/* ---- A thread whose post lives in a Private account ---- */

type ThreadItem = {uri: string; depth: number; value: Obj}

function postItem(post: PostView, depth: number): ThreadItem {
  return {
    uri: post.uri,
    depth,
    value: {$type: 'app.bsky.unspecced.defs#threadItemPost', post, moreParents: false, moreReplies: 0, opThread: false, hiddenByThreadgate: false, mutedByViewer: false},
  }
}

async function repliesUnder(c: Clients, owner: string, uri: string): Promise<PrivateRecordView[]> {
  const r = await listPrivateInteractions(c.pdsClient, owner, uri, {collection: POST}).catch(() => undefined)
  return (r?.records ?? []).filter((rec) => {
    const reply = rec.value.reply
    return isObj(reply) && isObj(reply.parent) && reply.parent.uri === uri
  })
}

/**
 * The thread of a post in a Private account you may read, in the flat
 * shape of getPostThreadV2: its parents (up to six), the post, and its
 * replies two levels down, oldest first. Undefined when it isn't one.
 */
export async function privateThread(uri: string): Promise<{thread: ThreadItem[]} | undefined> {
  const c = getCurrentClients()
  const owner = ownerOf(uri)
  if (!c || !owner || !(await canReadPrivate(owner))) return undefined
  const [anchorRaw] = await getPrivateRecords(c.pdsClient, owner, [uri]).catch(() => [] as PrivateRecordView[])
  if (!anchorRaw) return undefined
  const [anchor] = await toPostViews(c, [anchorRaw])
  if (!anchor) return undefined

  const parents: PostView[] = []
  let up = anchor.record.reply?.parent.uri
  while (up && parents.length < 6) {
    const found = (await postsAnywhere(c, [up])).get(up)
    if (!found) break
    parents.unshift(found)
    up = found.record.reply?.parent.uri
  }

  const items: ThreadItem[] = [...parents.map((p, i) => postItem(p, i - parents.length)), postItem(anchor, 0)]
  const oldest = (a: PostView, b: PostView) => a.indexedAt.localeCompare(b.indexedAt)
  /* The thread's threadgate: replies it refuses, and those its author hid, are left out. */
  const rootUri = rootOf(anchor)
  const root = rootUri === anchor.uri ? anchor : (parents.find((p) => p.uri === rootUri) ?? (await postsAnywhereBare(c, [rootUri])).get(rootUri))
  const gate = isPrivateSpaceUri(rootUri) ? (await gatesOf(c, [rootUri], THREADGATE)).get(rootUri) : undefined
  const allowed = async (list: PostView[]) => {
    if (!gate || !root) return list
    const keep = await Promise.all(
      list.map(async (r) => !gate.hiddenReplies?.includes(r.uri) && (await mayReply(c, {uri: rootUri, author: root.author.did, record: root.record as unknown as Obj}, gate, r.author.did))),
    )
    return list.filter((_, i) => keep[i])
  }
  /* Replies name the post by its space form, whichever form it was opened by. */
  const first = (await allowed(await toPostViews(c, await repliesUnder(c, owner, anchor.uri)))).sort(oldest)
  const second = await pooled(first, 4, async (r) => (await allowed(await toPostViews(c, await repliesUnder(c, owner, r.uri)))).sort(oldest))
  first.forEach((r, i) => {
    items.push(postItem(r, 1))
    for (const rr of second[i] ?? []) items.push(postItem(rr, 2))
  })
  return {thread: items}
}

/* ---- Your Private account's notifications ---- */

type RawNotification = {reason: string; author: string; record?: PrivateRecordView; indexedAt: string; isRead?: boolean}

/** One notification as the Notifications screen draws it (its NotificationView). */
export type PrivateNotification = {
  id: string
  isRead: boolean
  indexedAt: string
  type: string
  actor: ProfileBasic
  actors: ProfileBasic[]
  post?: PostView
  parent?: {type: 'post'; post: PostView} | {type: 'notFound'}
}

const REASON_TYPE: Record<string, string> = {request: 'privateRequest', 'follow-request': 'privateRequest', 'follow-approved': 'privateApproved'}

/** One page from the serving app: the standard Umbrae call, or (until it's served) the owner-only one. */
async function rawNotifications(c: Clients, app: string, cursor: string | undefined): Promise<{items: RawNotification[]; cursor?: string; standard: boolean}> {
  try {
    const out = await listPrivateNotifications(c.pdsClient, app, cursor ? {cursor} : {})
    const items = out.notifications.map((n): RawNotification => ({
      reason: n.reason,
      author: n.author,
      indexedAt: n.indexedAt,
      isRead: n.isRead,
      ...(n.uri && n.value ? {record: {uri: n.uri, cid: n.cid ?? '', author: n.author, value: n.value}} : {}),
    }))
    return {items, ...(out.cursor ? {cursor: out.cursor} : {}), standard: true}
  } catch {
    /* Not served yet: an owner's own, from the older call. */
    if (!(await canReadPrivate(c.did))) return {items: [], standard: false}
    const out = await listOwnPrivateNotifications(c.pdsClient, {app, ...(cursor ? {cursor} : {})})
    return {items: out.notifications, ...(out.cursor ? {cursor: out.cursor} : {}), standard: false}
  }
}

/**
 * Whether a notification is one you don't see: from someone you mute or
 * block (publicly, by list, or in Umbrae) or who blocks you, or a reply or
 * quote its thread's or post's gates refuse (the app sends those anyway).
 */
async function leftOut(c: Clients, n: RawNotification, actor: ProfileBasic | undefined): Promise<boolean> {
  const v = actor?.viewer
  if (v?.muted || v?.blocking || v?.blockedBy) return true
  const {umbraeBlocks, umbraeBlocksYou} = await import('../state/umbrae-blocks')
  if (umbraeBlocks(n.author) || umbraeBlocksYou(n.author)) return true
  const value = n.record?.value
  if (!value || !n.record) return false
  if (n.reason === 'reply' && isObj(value.reply) && isObj(value.reply.root)) {
    const rootUri = str(value.reply.root.uri)
    if (!rootUri || !isPrivateSpaceUri(rootUri)) return false
    const [gate, root] = await Promise.all([gatesOf(c, [rootUri], THREADGATE).then((g) => g.get(rootUri)), postsAnywhereBare(c, [rootUri]).then((m) => m.get(rootUri))])
    if (!gate || !root) return false
    return !!gate.hiddenReplies?.includes(n.record.uri) || !(await mayReply(c, {uri: rootUri, author: root.author.did, record: root.record as unknown as Obj}, gate, n.author))
  }
  if (n.reason === 'quote') {
    const q = quoteUriOf(value)
    if (!q || !isPrivateSpaceUri(q)) return false
    const gate = (await gatesOf(c, [q], POSTGATE)).get(q)
    /* The quoted post's author is the repo in its space address. */
    const quotedAuthor = /\/(did:[^/]+)\/app\.bsky\.feed\.post\/[^/]+$/.exec(q)?.[1] ?? ''
    return !mayQuote(gate, quotedAuthor, n.author, n.record.uri)
  }
  return false
}

/**
 * A page of your Private-account notifications: as an owner, likes,
 * reposts, replies, quotes and follow requests on yours; for anyone,
 * mentions in Private accounts that let you in, and approved follow
 * requests. `seenAt` marks what's read where the app doesn't say.
 */
export async function privateNotificationsPage(cursor: string | undefined, seenAt: string | undefined): Promise<{notifications: PrivateNotification[]; cursor?: string}> {
  const c = getCurrentClients()
  if (!c?.did) return {notifications: []}
  const app = await servingApp()
  if (!app) return {notifications: []}
  const out = await rawNotifications(c, app, cursor)
  const authors = await profilesOf(c, out.items.map((n) => n.author))
  const out_ = await Promise.all(out.items.map((n) => leftOut(c, n, authors.get(n.author)).catch(() => false)))
  const raw = out.items.filter((_, i) => !out_[i])
  /* What each is about: the reply, quote or mentioning post itself, and the post of yours it's on. */
  const ownPost = (reason: string) => reason === 'reply' || reason === 'quote' || reason === 'mention'
  const records = raw.flatMap((n) => (n.record && ownPost(n.reason) ? [n.record] : []))
  const views = new Map((await toPostViews(c, records, {counts: false})).map((v) => [v.uri, v]))
  const subjectOf = (n: RawNotification) => {
    const v = n.record?.value
    if (!v) return undefined
    if (n.reason === 'like' || n.reason === 'repost') return isObj(v.subject) ? str(v.subject.uri) : undefined
    if (n.reason === 'reply') return isObj(v.reply) && isObj(v.reply.parent) ? str(v.reply.parent.uri) : undefined
    return quoteUriOf(v)
  }
  const subjects = await postsAnywhere(c, raw.flatMap((n) => subjectOf(n) ?? []))
  const notifications = raw.map((n): PrivateNotification => {
    const actor = authors.get(n.author)!
    const subject = subjectOf(n)
    const about = subject ? subjects.get(subject) : undefined
    const own = n.record ? views.get(n.record.uri) : undefined
    const type = REASON_TYPE[n.reason] ?? n.reason
    return {
      id: `private:${n.record?.uri ?? `${n.reason}:${n.author}:${n.indexedAt}`}`,
      isRead: n.isRead ?? (!!seenAt && n.indexedAt <= seenAt),
      indexedAt: n.indexedAt,
      type,
      actor,
      actors: [actor],
      ...(ownPost(type) ? (own ? {post: own} : {}) : about ? {post: about} : {}),
      ...(type === 'reply' || type === 'quote' ? {parent: about ? {type: 'post' as const, post: about} : {type: 'notFound' as const}} : {}),
    }
  })
  return {notifications, ...(out.cursor ? {cursor: out.cursor} : {})}
}

/**
 * How many Private-account notifications are unread (0 when it can't be
 * read), and whether that's only a floor: the app counts up to 100.
 */
export async function privateUnreadCount(): Promise<{count: number; atLeast: boolean}> {
  const none = {count: 0, atLeast: false}
  const c = getCurrentClients()
  if (!c?.did) return none
  const app = await servingApp()
  if (!app) return none
  const count = await getPrivateUnreadCount(c.pdsClient, app).catch(() => 0)
  if (!count) return none
  const atLeast = count >= 100
  /* The app counts what you don't see too (mutes it doesn't hold, blocks, gates): those among the newest are taken off. */
  const page = await rawNotifications(c, app, undefined).catch(() => undefined)
  const unread = (page?.items ?? []).filter((n) => n.isRead === false)
  if (!unread.length) return {count, atLeast}
  const authors = await profilesOf(c, unread.map((n) => n.author))
  const hidden = (await Promise.all(unread.map((n) => leftOut(c, n, authors.get(n.author)).catch(() => false)))).filter(Boolean).length
  return {count: Math.max(0, count - hidden), atLeast}
}

/** Mark Private-account notifications seen, with the Umbrae ones. Never throws. */
export async function markPrivateSeen(seenAt: string): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) return
  const app = await servingApp()
  if (app) await updatePrivateSeen(c.pdsClient, app, seenAt).catch(() => {})
}

/* ---- Your own likes and reposts inside your Private account ---- */

/*
 * A Private account's likes and reposts are in its space, so the AppView
 * doesn't know them: they're read here (the newest few hundred) and shown
 * on the posts they're of.
 */
const inside = createRoot(() => {
  const [map, setMap] = createSignal(new Map<string, {like?: string; repost?: string}>())
  return {map, setMap}
})

/** Your like or repost of `uri` inside your Private account, if any. Reactive. */
export function insideInteraction(uri: string, kind: 'like' | 'repost'): string | undefined {
  return inside.map().get(uri)?.[kind]
}

/** Read your own likes and reposts inside your Private account (nothing when you aren't Private). */
export async function loadOwnInside(): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did || !(await canReadPrivate(c.did))) return
  const next = new Map<string, {like?: string; repost?: string}>()
  for (const [collection, kind] of [
    [LIKE, 'like'],
    [REPOST, 'repost'],
  ] as const) {
    let cursor: string | undefined
    for (let page = 0; page < 6; page++) {
      const r = await listPrivateRecords(c.pdsClient, c.did, collection, cursor ? {cursor} : {}).catch(() => undefined)
      if (!r) break
      for (const rec of r.records) {
        const subject = isObj(rec.value.subject) ? str(rec.value.subject.uri) : undefined
        if (subject && rec.author === c.did) next.set(subject, {...next.get(subject), [kind]: rec.uri})
      }
      if (!r.cursor) break
      cursor = r.cursor
    }
  }
  inside.setMap(next)
}

/* ---- Private accounts in Following ---- */

type FeedAPILike = {
  peekLatest(opts?: unknown): Promise<unknown>
  fetch(args: {cursor: string | undefined; since?: string; limit: number; signal?: AbortSignal}): Promise<{cursor?: string; startCursor?: string; feed: unknown[]}>
}

const rowTime = (item: FeedItem) => (item.reason as {indexedAt?: string} | undefined)?.indexedAt ?? item.post.indexedAt

/** Raw timeline items as feed rows: posts as they are, reposts with what they repost (dropped when it doesn't read). */
async function timelineRows(c: Clients, items: {record: PrivateRecordView; sortAt: string}[]): Promise<{item: FeedItem; at: string}[]> {
  const posts = items.filter((i) => i.record.value.$type === POST)
  const reposts = items.filter((i) => i.record.value.$type === REPOST)
  const views = new Map((await toPostViews(c, posts.map((i) => i.record))).map((v) => [v.uri, v]))
  const subjects = reposts.flatMap((i) => (isObj(i.record.value.subject) && str(i.record.value.subject.uri) ? [str(i.record.value.subject.uri)!] : []))
  const [found, by] = await Promise.all([subjects.length ? postsAnywhere(c, subjects) : Promise.resolve(new Map<string, PostView>()), profilesOf(c, reposts.map((i) => i.record.author))])
  const rows: {item: FeedItem; at: string}[] = []
  for (const i of items) {
    if (i.record.value.$type === POST) {
      const post = views.get(i.record.uri)
      if (post) rows.push({item: {post}, at: i.sortAt})
      continue
    }
    const subject = isObj(i.record.value.subject) ? str(i.record.value.subject.uri) : undefined
    const post = subject ? found.get(subject) : undefined
    const who = by.get(i.record.author)
    if (post && who) rows.push({item: {post, reason: {$type: 'app.bsky.feed.defs#reasonRepost', by: who, uri: i.record.uri, indexedAt: i.sortAt} as FeedItem['reason']}, at: i.sortAt})
  }
  return rows
}

/**
 * Following with the Private accounts you follow (and your own Private
 * posts) merged in by time: their timeline is read as far back as each
 * public page reaches, and its rows go in among that page's.
 */
class PrivateTimelineFeedAPI implements FeedAPILike {
  private buf: {item: FeedItem; at: string}[] = []
  private cursor: string | undefined
  private done = false
  private app: string | undefined

  constructor(
    private readonly inner: FeedAPILike,
    private readonly c: Clients,
  ) {}

  peekLatest(opts?: unknown) {
    return this.inner.peekLatest(opts)
  }

  /* More of the Private timeline until it reaches back to `floor` (or runs out). */
  private async fill(floor: string | undefined) {
    if (!this.app) this.app = await servingApp()
    if (!this.app) return void (this.done = true)
    let pages = 0
    while (!this.done && pages < 5 && (!this.buf.length || floor === undefined || this.buf[this.buf.length - 1]!.at >= floor)) {
      pages++
      const page = await getPrivateTimeline(this.c.pdsClient, this.app, {limit: 50, ...(this.cursor ? {cursor: this.cursor} : {})})
      this.buf.push(...(await timelineRows(this.c, page.items)))
      this.buf.sort((a, b) => b.at.localeCompare(a.at))
      this.cursor = page.cursor
      if (!page.cursor) this.done = true
      if (floor === undefined) break
    }
  }

  async fetch(args: {cursor: string | undefined; since?: string; limit: number; signal?: AbortSignal}) {
    const res = await this.inner.fetch(args)
    if (args.since !== undefined) return res
    /* From the top: the Private timeline from its top too. */
    if (args.cursor === undefined) {
      this.buf = []
      this.cursor = undefined
      this.done = false
    }
    const rows = res.feed as FeedItem[]
    /* The page reaches back to its oldest row; the last page takes everything left. */
    const floor = res.cursor && rows.length ? rows.reduce((m, r) => (rowTime(r) < m ? rowTime(r) : m), rowTime(rows[0]!)) : undefined
    try {
      await this.fill(floor)
    } catch {
      /* Not served (yet): Following as it is, asked again from the top next time. */
      this.done = true
      return res
    }
    const take = floor === undefined ? this.buf : this.buf.filter((r) => r.at >= floor)
    if (!take.length) return res
    this.buf = this.buf.filter((r) => !take.includes(r))
    const seen = new Set(rows.map((r) => `${r.post.uri} ${(r.reason as {uri?: string} | undefined)?.uri ?? ''}`))
    const merged = [...rows.map((item) => ({item, at: rowTime(item)})), ...take.filter((r) => !seen.has(`${r.item.post.uri} ${(r.item.reason as {uri?: string} | undefined)?.uri ?? ''}`))]
    merged.sort((a, b) => b.at.localeCompare(a.at))
    return {...res, feed: merged.map((r) => r.item)}
  }
}

let appCache: Promise<string | undefined> | undefined
function servingApp(): Promise<string | undefined> {
  appCache ??= import('#/horizon/umbrae/profile-scopes').then((m) => m.servingManagingApp()).catch(() => undefined)
  return appCache
}

/** Following with Private accounts' posts merged in, for a signed-in reader. */
export function withPrivateAccounts<T extends FeedAPILike>(feedDesc: string, api: T): T {
  const c = getCurrentClients()
  if (feedDesc !== 'following' || !c?.did) return api
  return new PrivateTimelineFeedAPI(api, c) as unknown as T
}
