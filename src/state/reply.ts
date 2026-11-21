import {type Client} from '@atproto/lex'
import {type AtUriString} from '@atproto/syntax'
import {post as postAction} from '@bsky/sdk'
import {RichText} from '@bsky/sdk/richtext'
import {createRoot, createSignal} from 'solid-js'
import {createStore, produce} from 'solid-js/store'

import {combineVerdicts, readAppviewRelationships} from '#/horizon/private/api/reply-block'

import {isKryphocron} from '../lib/paths'
import {forgetThread} from './threads'
import type {PostView, StrongRef} from '../types'

/*
 * Public replies. Before anything is written, the block check runs
 * runs it for kryphocron replies (model (c)): the
 * parent's author and the thread's original poster, either direction, list
 * blocks included, read from the AppView with the viewer's session. Only a
 * clear verdict lets the reply out; an unreachable check refuses too.
 *
 * Replies to kryphocron posts are refused here. They go through the shared code's
 * kryphocron posting path, which isn't wired in yet, and must never be sent
 * as a public reply.
 */
export const MAX_GRAPHEMES = 300

export class ReplyRefusedError extends Error {}

export const BLOCKED_TEXT = 'You can’t reply to this post.'
export const CHECK_FAILED_TEXT = 'Couldn’t reach the post you’re replying to. Try again in a moment.'
export const KRYPHOCRON_TEXT = 'Replying to kryphocron posts isn’t in the Zenith yet.'

export type ReplyClients = {did: string; pdsClient: Client; appviewClient: Client}

/** The thread root a reply to `parent` belongs to. */
export function rootOf(parent: PostView): StrongRef {
  return parent.record.reply?.root ?? {uri: parent.uri, cid: parent.cid}
}

function authorOf(uri: string) {
  return /^at:\/\/([^/]+)\//.exec(uri)?.[1]
}

/** Why replying to `parent` isn't possible, or undefined when it is. */
export function replyBlockedReason(parent: PostView): string | undefined {
  if (isKryphocron(parent.uri) || isKryphocron(rootOf(parent).uri)) return KRYPHOCRON_TEXT
  if (parent.viewer?.replyDisabled) return 'The author limits who can reply to this post.'
  return undefined
}

/** The DIDs the block check covers: parent author and thread owner, never the viewer. */
export function blockPairs(did: string, parent: PostView): string[] {
  const out = new Set<string>()
  const parentAuthor = parent.author.did
  const owner = authorOf(rootOf(parent).uri)
  if (parentAuthor && parentAuthor !== did) out.add(parentAuthor)
  if (owner && owner !== did) out.add(owner)
  return [...out]
}

export async function sendPublicReply(
  clients: ReplyClients,
  parent: PostView,
  text: string,
): Promise<{uri: string; cid: string}> {
  const reason = replyBlockedReason(parent)
  if (reason) throw new ReplyRefusedError(reason)

  const pairs = blockPairs(clients.did, parent)
  if (pairs.length) {
    const relations = await readAppviewRelationships(clients.appviewClient, clients.did, pairs)
    const verdict = combineVerdicts(pairs.map((d) => relations.get(d) ?? 'unknown'))
    if (verdict === 'blocked') throw new ReplyRefusedError(BLOCKED_TEXT)
    if (verdict !== 'clear') throw new ReplyRefusedError(CHECK_FAILED_TEXT)
  }

  const rt = await RichText.resolve(text.trim(), {resolver: clients.appviewClient})
  if (rt.graphemeLength > MAX_GRAPHEMES) throw new ReplyRefusedError(`Replies can be up to ${MAX_GRAPHEMES} characters.`)
  const lang = navigator.language?.split('-')[0]
  const root = rootOf(parent)
  const res = await clients.pdsClient.call(postAction, {
    text: rt.text,
    facets: rt.facets as never,
    langs: lang ? [lang] : undefined,
    reply: {
      root: {uri: root.uri as AtUriString, cid: root.cid as never},
      parent: {uri: parent.uri as AtUriString, cid: parent.cid as never},
    },
  })
  return {uri: res.uri, cid: res.cid}
}

/*
 * Composer and pending-reply state, shared by the dialog and the thread view.
 * A sent reply shows under its parent at once, marked as sending, so the
 * thread never waits on the network to show what was just written.
 */
export type LocalReply = {
  key: string
  parentUri: string
  text: string
  status: 'sending' | 'sent'
  createdAt: string
}

export const composer = createRoot(() => {
  const [target, setTarget] = createSignal<PostView>()
  const [error, setError] = createSignal<string>()
  const drafts = new Map<string, string>()
  const [local, setLocal] = createStore<LocalReply[]>([])
  return {target, setTarget, error, setError, drafts, local, setLocal}
})

export function openReply(parent: PostView) {
  composer.setError(undefined)
  composer.setTarget(parent)
}

export function closeReply() {
  composer.setTarget(undefined)
}

export function localRepliesTo(parentUri: string) {
  return composer.local.filter((r) => r.parentUri === parentUri)
}

let seq = 0

/** Close the composer, show the reply at once, and send it. */
export async function submitReply(clients: ReplyClients, parent: PostView, text: string) {
  const key = `local-${++seq}`
  composer.setLocal(
    produce((all) => {
      all.unshift({key, parentUri: parent.uri, text: text.trim(), status: 'sending', createdAt: new Date().toISOString()})
    }),
  )
  composer.drafts.delete(parent.uri)
  closeReply()
  try {
    await sendPublicReply(clients, parent, text)
    composer.setLocal((r) => r.key === key, 'status', 'sent')
    forgetThread(parent.uri)
    forgetThread(rootOf(parent).uri)
    return true
  } catch (e) {
    composer.setLocal((all) => all.filter((r) => r.key !== key))
    composer.drafts.set(parent.uri, text)
    composer.setError(e instanceof Error ? e.message : String(e))
    composer.setTarget(parent)
    return false
  }
}
