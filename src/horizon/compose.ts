import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'
import {RichText} from '@bsky/sdk/richtext'
import {nanoid} from 'nanoid'

import {post as corePost} from '#/lib/api/index'
import {postUriToRelativePath, toBskyAppUrl} from '#/lib/strings/url-helpers'
import {type AudienceEntry, loadAudiences} from '#/horizon/private/api/audiences'
import {
  chooseComposeVisibility,
  type ComposeAudience,
  type ComposeVisibility,
  getComposeVisibility,
  initialComposeVisibility,
  setComposeReplyRef,
  startComposeVisibility,
} from '#/horizon/private/composer/state'
import {outboxNextUse, subscribeOutboxNotices} from '#/horizon/private/outbox'
import {isPrivatePostUri, privatePostPath, privateShareUrl} from '#/horizon/private/uri'
import {createPostgateRecord} from '#/state/queries/postgate/util'
import {threadgateRecordToAllowUISetting} from '#/state/queries/threadgate/util'
import {PRIVATE_POSTING} from '#/horizon/switches'

import {accountPrefs} from '../state/account-prefs'
import {settings} from '../state/settings'
import type {PostView} from '../types'
import type {Bridge} from './bridge'

/*
 * Posting, through the shared `post()`: one path for a new post, a reply
 * or a quote, public or kryphocron. the shared `post()` routes a kryphocron
 * compose, or any reply to a kryphocron post, to `postPrivate` (its audience,
 * encoder, outbox and block checks); everything else goes public with
 * the shared spoilers, content warnings, posting-as fronters, per-account TID
 * clock and interaction settings. The composer's Public/Kryphocron choice and
 * audience live in the shared compose-visibility store.
 */
export type ComposeTarget = {replyTo?: PostView; quote?: PostView}

export type {AudienceEntry, ComposeAudience, ComposeVisibility}

/**
 * Start a compose session: the reply ref and the starting visibility, as
 * the shared composer does. Resolves once the account's posting defaults have
 * been read and applied (they may change the starting visibility).
 */
export async function startCompose(bridge: Bridge, target: ComposeTarget): Promise<void> {
  const replyUri = target.replyTo?.uri
  const quoteUri = target.quote?.uri
  setComposeReplyRef(
    target.replyTo
      ? {
          uri: target.replyTo.uri,
          cid: target.replyTo.cid,
          text: target.replyTo.record.text,
          author: target.replyTo.author as never,
          embed: target.replyTo.embed as never,
        }
      : undefined,
  )
  /*
   * Zenith's own posting defaults (state/settings.ts), not
   * the shared record, while the client is built.
   */
  const member = !!bridge.source()
  startComposeVisibility(initialComposeVisibility(replyUri, member ? {...settings.postingDefaults} : undefined, quoteUri))
}

export function endCompose() {
  setComposeReplyRef(undefined)
}

export function chooseVisibility(change: Partial<Pick<ComposeVisibility, 'visibility' | 'audience'>>) {
  chooseComposeVisibility(change)
}

export const currentVisibility = getComposeVisibility

export {canPostKryphocron} from './posting'

export function listAudiences(bridge: Bridge): Promise<AudienceEntry[]> {
  const {did, pdsClient, prismClient} = bridge.clients
  return loadAudiences({did, pdsClient, prismClient})
}

/** The quote embed's link, as the shared composer builds it. */
function quoteLink(quote: PostView) {
  if (isPrivatePostUri(quote.uri)) {
    const m = /^at:\/\/([^/]+)\/[^/]+\/([^/]+)$/.exec(quote.uri)
    return m ? {type: 'link' as const, uri: privateShareUrl(privatePostPath(m[1]!, m[2]!))} : undefined
  }
  const path = postUriToRelativePath(quote.uri)
  return path ? {type: 'link' as const, uri: toBskyAppUrl(path)} : undefined
}

/** An attached image, as the shared composer holds it (path is an object URL here). */
export type ComposeImage = {alt: string; source: {id: string; path: string; width: number; height: number; mime: string}}

export const MAX_IMAGES = 4

/** Read a picked file into a ComposeImage: its object URL and natural size. */
export function imageFromFile(file: File): Promise<ComposeImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () =>
      resolve({alt: '', source: {id: nanoid(), path: url, width: img.naturalWidth, height: img.naturalHeight, mime: file.type || 'image/jpeg'}})
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`Couldn’t read ${file.name} as an image.`))
    }
    img.src = url
  })
}

const interaction = () => accountPrefs()?.postInteractionSettings as {threadgateAllowRules?: unknown[]; postgateEmbeddingRules?: unknown[]} | undefined

function buildThread(text: string, quote: PostView | undefined, images: ComposeImage[] = []) {
  const richtext = new RichText({text})
  return {
    posts: [
      {
        id: nanoid(),
        richtext,
        shortenedGraphemeLength: richtext.graphemeLength,
        labels: [],
        embed: {
          quote: quote ? quoteLink(quote) : undefined,
          media: images.length ? {type: 'images' as const, images} : undefined,
          link: undefined,
        },
      },
    ],
    /* The account's interaction defaults (Moderation > Interaction settings), as the shared composer starts with. */
    postgate: createPostgateRecord({post: '', embeddingRules: interaction()?.postgateEmbeddingRules ?? []}),
    threadgate: threadgateRecordToAllowUISetting({
      $type: 'app.bsky.feed.threadgate',
      post: '' as never,
      createdAt: toDatetimeString(new Date()),
      allow: interaction()?.threadgateAllowRules,
    }),
  }
}

export type SendClients = {pdsClient: Client; appviewClient: Client; chatClient: Client}

/** Send the compose through the shared post(). Returns the new post URIs. */
export async function sendCompose(
  bridge: Bridge,
  target: ComposeTarget,
  text: string,
  onStateChange?: (s: string) => void,
  images: ComposeImage[] = [],
): Promise<string[]> {
  const {pdsClient, appviewClient, queryClient} = bridge.clients
  /* The post language(s) from Languages settings; comma-joined. */
  const langs = settings.languages.postLanguage.split(',').map((l) => l.trim()).filter(Boolean)
  const res = await corePost(queryClient as never, {
    thread: buildThread(text.trim(), target.quote, images) as never,
    replyTo: target.replyTo?.uri,
    langs: langs.length ? langs : undefined,
    appviewClient,
    chatClient: bridge.chatClient,
    pdsClient,
    onStateChange,
  })
  return res.uris
}

/** The outbox's account-wide part: next use on start and on return. */
export function startOutbox(did: string, onNotice: (text: string) => void): () => void {
  if (!PRIVATE_POSTING) return () => {}
  const unsub = subscribeOutboxNotices((notice: {text: string}) => onNotice(notice.text))
  void outboxNextUse(did)
  const onVisible = () => {
    if (document.visibilityState === 'visible') void outboxNextUse(did)
  }
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    unsub()
    document.removeEventListener('visibilitychange', onVisible)
  }
}
