/*
 * A hidden post as `app.bsky.feed.defs#postView`, so Horizon's own post
 * components render it as they do any other (stage 1 of putting hidden posts
 * in the stock components; design §6.2). Modelled on the Private adapter
 * (`private/adapt/post-view.ts`):
 *
 * - the record becomes an `app.bsky.feed.post` (its fields are the same);
 * - the author is the public profile where the AppView has one (the author
 *   merge, `private/adapt/profiles.ts`), else prism's `{did, handle}`;
 * - a quote is hydrated: a hidden quoted post from prism (`getPosts`), a
 *   public one from the AppView, or not found;
 * - images are fetched from prism first and given as in-memory addresses,
 *   since the stock image components need a URL; nothing reaches a CDN;
 * - the post's facts (its group, the viewer's like) go to an in-memory store
 *   that the hidden branches read (`isHiddenPostUri`, `getHiddenPostFacts`).
 *
 * Nothing here is persisted (design §6.3).
 */

import {type Client} from '@atproto/lex'
import {type AtUriString} from '@atproto/syntax'

import {createEmbedViewRecordFromPost} from '#/state/queries/postgate/util'
import {fetchPublicAuthors} from '#/horizon/private/adapt/profiles'
import {app} from '#/lexicons'
import {
  clearFacts,
  findShownHiddenPost,
  getHiddenPostFacts,
  type HiddenPostFacts,
  rememberShownHiddenPost as remember,
  setHiddenPostFacts,
  shownHiddenPostByUri,
} from './facts'
import {isHiddenPostUri} from './post-uri'
import {
  blobCid,
  type BlockedPostView,
  getHiddenPosts,
  getHiddenPostsAndBlocked,
  hiddenImageUrl,
  type HiddenPostView,
  postFeeds,
} from './read'
import {containsSpaceUri} from './rules/uri'

export {isHiddenPostUri}
export {getHiddenPostFacts, type HiddenPostFacts, setHiddenPostFacts}

export {findShownHiddenPost, shownHiddenPostByUri}

/** Forget every hidden post's facts (sign-out, account switch). */
export function clearHiddenPostFacts() {
  clearFacts()
}

type BlobLike = {
  ref?: unknown
  cid?: unknown
  mimeType?: string
}

type RecordImage = {
  image?: BlobLike
  alt?: string
  aspectRatio?: {width: number; height: number}
}

async function imagesView(
  pdsClient: Client,
  uri: string,
  images: RecordImage[],
): Promise<app.bsky.embed.images.View | undefined> {
  const viewed = await Promise.all(
    images.map(async each => {
      const cid = blobCid(each.image)
      if (!cid) return undefined
      try {
        const url = await hiddenImageUrl(pdsClient, uri, cid)
        return {
          thumb: url,
          fullsize: url,
          alt: each.alt ?? '',
          ...(each.aspectRatio ? {aspectRatio: each.aspectRatio} : {}),
        }
      } catch {
        return undefined
      }
    }),
  )
  const shown = viewed.filter(each => each !== undefined)
  if (shown.length === 0) return undefined
  return {
    $type: 'app.bsky.embed.images#view',
    images: shown,
  } as app.bsky.embed.images.View
}

/**
 * A gallery (Umbrae v0.10.1; prism serves it as stored): each `#image`
 * item with an aspect ratio, its image from prism. Items of other types,
 * and images that fail to load, are left out.
 */
async function galleryView(
  pdsClient: Client,
  uri: string,
  items: unknown[],
): Promise<app.bsky.embed.gallery.View | undefined> {
  const viewed = await Promise.all(
    items.map(async raw => {
      const item = (raw ?? {}) as RecordImage & {$type?: unknown}
      if (item.$type !== 'app.bsky.embed.gallery#image') return undefined
      const ratio = item.aspectRatio
      const cid = blobCid(item.image)
      if (
        !cid ||
        !ratio ||
        !Number.isInteger(ratio.width) ||
        !Number.isInteger(ratio.height) ||
        ratio.width < 1 ||
        ratio.height < 1
      ) {
        return undefined
      }
      try {
        const url = await hiddenImageUrl(pdsClient, uri, cid)
        return {
          $type: 'app.bsky.embed.gallery#viewImage',
          thumbnail: url,
          fullsize: url,
          alt: typeof item.alt === 'string' ? item.alt : '',
          aspectRatio: {width: ratio.width, height: ratio.height},
        }
      } catch {
        return undefined
      }
    }),
  )
  const shown = viewed.filter(each => each !== undefined)
  if (shown.length === 0) return undefined
  return {
    $type: 'app.bsky.embed.gallery#view',
    items: shown,
  } as app.bsky.embed.gallery.View
}

async function externalView(
  pdsClient: Client,
  uri: string,
  external: {
    uri?: string
    title?: string
    description?: string
    thumb?: BlobLike
  },
): Promise<app.bsky.embed.external.View | undefined> {
  if (typeof external.uri !== 'string') return undefined
  const cid = external.thumb ? blobCid(external.thumb) : undefined
  let thumb: string | undefined
  if (cid) {
    thumb = await hiddenImageUrl(pdsClient, uri, cid).catch(() => undefined)
  }
  return {
    $type: 'app.bsky.embed.external#view',
    external: {
      uri: external.uri,
      title: external.title ?? '',
      description: external.description ?? '',
      ...(thumb ? {thumb} : {}),
    },
  } as app.bsky.embed.external.View
}

/**
 * The embed view of a hidden post's record embed. Images and link cards
 * only for now; a quote is left out (stage 4 brings quotes of public posts).
 */
async function embedView(
  pdsClient: Client,
  uri: string,
  embed: unknown,
  quotes: QuoteViews,
): Promise<StockEmbedView | undefined> {
  if (!embed || typeof embed !== 'object') return undefined
  const e = embed as {
    $type?: string
    images?: RecordImage[]
    items?: unknown[]
    external?: Parameters<typeof externalView>[2]
    record?: {uri?: unknown; record?: {uri?: unknown}}
    media?: {
      $type?: string
      images?: RecordImage[]
      items?: unknown[]
      external?: Parameters<typeof externalView>[2]
    }
  }
  if (e.$type === 'app.bsky.embed.record') {
    return quoteView(e.record?.uri, quotes)
  }
  if (e.$type === 'app.bsky.embed.recordWithMedia') {
    const record = quoteView(e.record?.record?.uri, quotes)
    const media = await embedView(pdsClient, uri, e.media, quotes)
    if (!record) return media
    if (!media) return record
    return {
      $type: 'app.bsky.embed.recordWithMedia#view',
      record,
      media,
    } as app.bsky.embed.recordWithMedia.View
  }
  if (e.$type === 'app.bsky.embed.images' && Array.isArray(e.images)) {
    return imagesView(pdsClient, uri, e.images)
  }
  if (e.$type === 'app.bsky.embed.gallery' && Array.isArray(e.items)) {
    return galleryView(pdsClient, uri, e.items)
  }
  if (e.$type === 'app.bsky.embed.external' && e.external) {
    return externalView(pdsClient, uri, e.external)
  }
  return undefined
}

type StockEmbedView =
  | app.bsky.embed.images.View
  | app.bsky.embed.gallery.View
  | app.bsky.embed.external.View
  | app.bsky.embed.record.View
  | app.bsky.embed.recordWithMedia.View

/**
 * Quoted posts by address, as stock views, or a post across a block;
 * absent when not visible.
 */
type QuoteViews = Map<string, app.bsky.feed.defs.PostView | BlockedPostView>

function quotedUri(embed: unknown): string | undefined {
  const e = embed as
    | {$type?: string; record?: {uri?: unknown; record?: {uri?: unknown}}}
    | undefined
  const uri =
    e?.$type === 'app.bsky.embed.record'
      ? e.record?.uri
      : e?.$type === 'app.bsky.embed.recordWithMedia'
        ? e.record?.record?.uri
        : undefined
  return typeof uri === 'string' ? uri : undefined
}

function quoteView(
  uri: unknown,
  quotes: QuoteViews,
): app.bsky.embed.record.View | undefined {
  if (typeof uri !== 'string') return undefined
  const post = quotes.get(uri)
  if (
    post &&
    '$type' in post &&
    post.$type === 'app.bsky.feed.defs#blockedPost'
  ) {
    return {
      $type: 'app.bsky.embed.record#view',
      record: {
        $type: 'app.bsky.embed.record#viewBlocked',
        uri,
        blocked: true,
        author: post.author,
      },
    } as app.bsky.embed.record.View
  }
  return {
    $type: 'app.bsky.embed.record#view',
    record: post
      ? createEmbedViewRecordFromPost(post)
      : {$type: 'app.bsky.embed.record#viewNotFound', uri, notFound: true},
  } as app.bsky.embed.record.View
}

/**
 * The posts a page of hidden posts quotes: hidden ones from prism (made
 * stock without their own quotes, one level as the stock embeds show), public
 * ones from the AppView. A quote the viewer can't see is left out, and shows
 * as not found.
 */
async function fetchQuotes(
  pdsClient: Client,
  appview: Client,
  views: HiddenPostView[],
): Promise<QuoteViews> {
  const uris = [
    ...new Set(views.flatMap(view => quotedUri(view.record.embed) ?? [])),
  ]
  const hidden = uris.filter(isHiddenPostUri)
  const [found, blocked] = await Promise.all([
    fetchPostViews(
      pdsClient,
      appview,
      uris.filter(u => !isHiddenPostUri(u)),
    ),
    hidden.length
      ? getHiddenPostsAndBlocked(pdsClient, hidden)
          .then(async ({posts, blocked: across}) => ({
            posts: await toStockPostViews(pdsClient, appview, posts, false),
            across,
          }))
          .catch(() => ({posts: [], across: []}))
      : {posts: [], across: []},
  ])
  const out: QuoteViews = new Map(found)
  for (const post of blocked.posts) out.set(post.uri, post)
  // A quoted hidden post across a block (v0.10.8): the stock blocked quote.
  for (const b of blocked.across) out.set(b.uri, b)
  return out
}

/**
 * Posts by address, as stock views: hidden ones from prism (made stock
 * without their own quotes), public ones from the AppView. One the viewer
 * can't see is left out.
 */
export async function fetchPostViews(
  pdsClient: Client,
  appview: Client,
  uris: string[],
): Promise<Map<string, app.bsky.feed.defs.PostView>> {
  const hidden = uris.filter(isHiddenPostUri)
  const isPublicPost = (uri: string) =>
    !isHiddenPostUri(uri) && uri.includes('/app.bsky.feed.post/')
  const publicUris = uris.filter(isPublicPost)
  const found = new Map<string, app.bsky.feed.defs.PostView>()
  const [hiddenViews, publicViews] = await Promise.all([
    hidden.length
      ? getHiddenPosts(pdsClient, hidden)
          .then(views => toStockPostViews(pdsClient, appview, views, false))
          .catch(() => [])
      : [],
    publicUris.length
      ? appview
          .call(app.bsky.feed.getPosts, {
            uris: publicUris.slice(0, 25) as AtUriString[],
          })
          .then(res => res.posts)
          .catch(() => [])
      : [],
  ])
  for (const post of [...hiddenViews, ...publicViews]) {
    found.set(post.uri, post)
  }
  return found
}

/**
 * The record as an `app.bsky.feed.post`, without what names hidden
 * addresses (`reply`, a hidden quote): those aren't at-uris, and the stock
 * record check would drop the whole post. Their refs live in the facts and
 * the embed view instead.
 */
function stockRecord(record: HiddenPostView['record']) {
  const {$type: _type, reply: _reply, embed, ...fields} = record
  const keepsEmbed =
    embed !== undefined && !containsSpaceUri(JSON.stringify(embed))
  return {
    ...fields,
    ...(keepsEmbed ? {embed} : {}),
    $type: 'app.bsky.feed.post',
  }
}

const docHandles = new Map<string, Promise<string | undefined>>()

/**
 * The handle an account's DID document claims (`alsoKnownAs`), for an
 * author neither prism nor the AppView knows. Public data; kept in memory.
 */
function didDocHandle(did: string): Promise<string | undefined> {
  const known = docHandles.get(did)
  if (known) return known
  const url = did.startsWith('did:plc:')
    ? `https://plc.directory/${did}`
    : did.startsWith('did:web:')
      ? `https://${decodeURIComponent(did.slice(8))}/.well-known/did.json`
      : undefined
  const found = (async () => {
    if (!url) return undefined
    try {
      const response = await fetch(url)
      if (!response.ok) return undefined
      const doc = (await response.json()) as {alsoKnownAs?: unknown}
      const aka = Array.isArray(doc.alsoKnownAs) ? doc.alsoKnownAs : []
      const first = aka.find(
        (each): each is string =>
          typeof each === 'string' && each.startsWith('at://'),
      )
      return first ? first.slice('at://'.length) : undefined
    } catch {
      return undefined
    }
  })()
  docHandles.set(did, found)
  return found
}

async function fallbackAuthor(author: {did: string; handle: string}) {
  const handle =
    author.handle && author.handle !== 'handle.invalid'
      ? author.handle
      : ((await didDocHandle(author.did)) ?? author.handle)
  return {
    $type: 'app.bsky.actor.defs#profileViewBasic' as const,
    did: author.did,
    handle,
  }
}

/**
 * The author's public profile where the AppView has one, else prism's; a
 * handle neither knows (`handle.invalid`) taken from the DID document.
 */
async function withKnownHandle(
  profile: app.bsky.actor.defs.ProfileViewBasic | undefined,
  author: {did: string; handle: string},
): Promise<app.bsky.actor.defs.ProfileViewBasic> {
  if (!profile)
    return (await fallbackAuthor(
      author,
    )) as app.bsky.actor.defs.ProfileViewBasic
  if (profile.handle && profile.handle !== 'handle.invalid') return profile
  const fallback = await fallbackAuthor(author)
  return {...profile, handle: fallback.handle as typeof profile.handle}
}

/** A quote's media alone, for a post shown inside another's quote. */
function withoutQuote(embed: unknown): unknown {
  const e = embed as {$type?: string; media?: unknown} | undefined
  if (e?.$type === 'app.bsky.embed.record') return undefined
  if (e?.$type === 'app.bsky.embed.recordWithMedia') return e.media
  return embed
}

type Ref = {uri: string; cid: string}

/** A reply's root and parent refs, as the facts keep them. */
function replyRoot(reply: unknown): {root?: Ref; parent?: Ref} {
  const r = reply as
    | {
        root?: {uri?: unknown; cid?: unknown}
        parent?: {uri?: unknown; cid?: unknown}
      }
    | undefined
  const ref = (v: {uri?: unknown; cid?: unknown} | undefined) =>
    typeof v?.uri === 'string' && typeof v.cid === 'string'
      ? {uri: v.uri, cid: v.cid}
      : undefined
  const root = ref(r?.root)
  const parent = ref(r?.parent)
  return {...(root ? {root} : {}), ...(parent ? {parent} : {})}
}

/**
 * Hidden post views as stock post views, the authors merged with their
 * public profiles and the images fetched. Records its facts for each.
 */
export async function toStockPostViews(
  pdsClient: Client,
  appview: Client,
  views: HiddenPostView[],
  withQuotes = true,
): Promise<app.bsky.feed.defs.PostView[]> {
  const [authors, quotes] = await Promise.all([
    fetchPublicAuthors(
      appview,
      views.map(view => view.author.did),
    ).catch(() => new Map<string, app.bsky.actor.defs.ProfileViewBasic>()),
    withQuotes
      ? fetchQuotes(pdsClient, appview, views)
      : Promise.resolve<QuoteViews>(new Map()),
  ])
  return Promise.all(
    views.map(async view => {
      setHiddenPostFacts(view.uri, {
        space: view.space,
        cid: view.cid,
        authorDid: view.author.did,
        ...(view.viewer?.like ? {like: view.viewer.like} : {}),
        ...replyRoot(view.record.reply),
      })
      const embed = withQuotes
        ? await embedView(pdsClient, view.uri, view.record.embed, quotes)
        : await embedView(
            pdsClient,
            view.uri,
            withoutQuote(view.record.embed),
            quotes,
          )
      const feeds = postFeeds(view)
      const stock = {
        $type: 'app.bsky.feed.defs#postView',
        uri: view.uri,
        cid: view.cid,
        author: await withKnownHandle(
          authors.get(view.author.did),
          view.author,
        ),
        record: stockRecord(view.record),
        ...(embed
          ? {embed: embed as app.bsky.feed.defs.PostView['embed']}
          : {}),
        indexedAt: view.indexedAt,
        likeCount: view.likeCount ?? 0,
        replyCount: view.replyCount ?? 0,
        repostCount: view.repostCount ?? 0,
        quoteCount: view.quoteCount ?? 0,
        viewer: {
          ...(view.viewer?.like ? {like: view.viewer.like} : {}),
          ...(view.viewer?.repost ? {repost: view.viewer.repost} : {}),
          // prism's gate marks; the stock reply and quote controls read them.
          ...(view.viewer?.replyDisabled === true ? {replyDisabled: true} : {}),
          ...(view.viewer?.embeddingDisabled === true
            ? {embeddingDisabled: true}
            : {}),
        },
        labels: (view.labels ?? []) as app.bsky.feed.defs.PostView['labels'],
        // The community feeds it shows in (v0.7.0), checked; read again
        // with `postFeeds`.
        ...(feeds.length ? {feeds} : {}),
      } as app.bsky.feed.defs.PostView
      remember(stock)
      return stock
    }),
  )
}
