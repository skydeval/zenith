import {type Client} from '@atproto/lex'
import {createRoot, createSignal} from 'solid-js'
import {createStore, produce} from 'solid-js/store'

import {combineVerdicts, readAppviewRelationships} from '#/horizon/private/api/reply-block'

import {isKryphocron} from '../lib/paths'
import type {PostView, StrongRef} from '../types'
import {openComposeNext} from './deck'
import {forgetThread} from './threads'

/*
 * Composing: new posts, replies and quotes. Sending goes through the shared code's
 * `post()` (see horizon/compose.ts), which routes a kryphocron compose, or any
 * reply to a kryphocron post, to `postPrivate` with its own block check.
 *
 * A public reply also takes the block check here before anything is written,
 * as the shared code runs it for kryphocron replies (model (c)): the parent's author and the thread's original poster, either
 * direction, list blocks included. Only a clear verdict lets it out; an
 * unreachable check refuses too.
 */
export const MAX_GRAPHEMES = 300

export class ReplyRefusedError extends Error {}

export const BLOCKED_TEXT = 'You can’t reply to this post.'
export const CHECK_FAILED_TEXT = 'Couldn’t reach the post you’re replying to. Try again in a moment.'
export const KRYPHOCRON_TEXT = 'Replying to kryphocron posts needs kryphocron membership.'

export type ReplyClients = {did: string; appviewClient: Client}

/** The thread root a reply to `parent` belongs to. */
export function rootOf(parent: PostView): StrongRef {
  return parent.record.reply?.root ?? {uri: parent.uri, cid: parent.cid}
}

function authorOf(uri: string) {
  return /^at:\/\/([^/]+)\//.exec(uri)?.[1]
}

/** Whether a reply to `parent` takes the kryphocron path. */
export function repliesKryphocron(parent: PostView) {
  return isKryphocron(parent.uri) || isKryphocron(rootOf(parent).uri)
}

/** Why replying to `parent` isn't possible, or undefined when it is. */
export function replyBlockedReason(parent: PostView, canKryphocron: boolean): string | undefined {
  if (repliesKryphocron(parent) && !canKryphocron) return KRYPHOCRON_TEXT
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

/** Refuses unless the public reply block check is clear. */
export async function assertPublicReplyAllowed(clients: ReplyClients, parent: PostView) {
  const pairs = blockPairs(clients.did, parent)
  if (!pairs.length) return
  const relations = await readAppviewRelationships(clients.appviewClient, clients.did, pairs)
  const verdict = combineVerdicts(pairs.map((d) => relations.get(d) ?? 'unknown'))
  if (verdict === 'blocked') throw new ReplyRefusedError(BLOCKED_TEXT)
  if (verdict !== 'clear') throw new ReplyRefusedError(CHECK_FAILED_TEXT)
}

/** `inColumn`: a reply written in a column beside the one it came from, not in the modal. */
export type Target = {replyTo?: PostView; quote?: PostView; inColumn?: boolean}

export type SendDeps = {
  clients: ReplyClients
  canKryphocron: boolean
  /** Whether the open compose is set to kryphocron. */
  composeIsKryphocron: () => boolean
  /** the shared post(). */
  send: (target: Target, text: string) => Promise<string[]>
}

/**
 * Send a compose. A reply that takes the public path must pass the block
 * check first; the kryphocron path's check is the shared, inside
 * postPrivate. Nothing is sent when either refuses.
 */
export async function sendCompose(deps: SendDeps, target: Target, text: string): Promise<string[]> {
  const parent = target.replyTo
  if (parent) {
    const reason = replyBlockedReason(parent, deps.canKryphocron)
    if (reason) throw new ReplyRefusedError(reason)
    const kryphocronPath = repliesKryphocron(parent) || deps.composeIsKryphocron()
    if (!kryphocronPath) await assertPublicReplyAllowed(deps.clients, parent)
  }
  return deps.send(target, text)
}

/*
 * Composer and pending-post state, shared by the dialog and the thread view.
 * A sent reply shows under its parent at once, marked as sending, so the
 * thread never waits on the network to show what was just written.
 */
export type LocalReply = {
  key: string
  parentUri: string
  text: string
  kryphocron: boolean
  status: 'sending' | 'sent'
  createdAt: string
  /** The sent post's address, once the server gives it. */
  uri?: string
}

export const composer = createRoot(() => {
  const [target, setTarget] = createSignal<Target>()
  const [error, setError] = createSignal<string>()
  const [state, setState] = createSignal<string>()
  const drafts = new Map<string, string>()
  const [local, setLocal] = createStore<LocalReply[]>([])
  /* Goes up each time a reply is sent, so open threads read themselves again. */
  const [sent, setSent] = createSignal(0)
  /* Where a reply in a column is written: the Reply column's body, while it's open. */
  const [host, setHost] = createSignal<HTMLElement>()
  return {target, setTarget, error, setError, state, setState, drafts, local, setLocal, sent, setSent, host, setHost}
})

export const draftKey = (t: Target) => t.replyTo?.uri ?? (t.quote ? `quote:${t.quote.uri}` : 'new')

export function openComposer(target: Target) {
  composer.setError(undefined)
  composer.setState(undefined)
  composer.setTarget(target)
}

/** Reply to a post: from a column (`fromColumn`, its box id), in a Reply column right after it; otherwise in the modal. */
export function openReply(parent: PostView, fromColumn?: string) {
  if (fromColumn && openComposeNext(fromColumn)) openComposer({replyTo: parent, inColumn: true})
  else openComposer({replyTo: parent})
}

export function closeComposer() {
  composer.setTarget(undefined)
}

export function localRepliesTo(parentUri: string) {
  return composer.local.filter((r) => r.parentUri === parentUri)
}

/** Addresses of replies sent this session, which their thread shows under the post they answer. */
export function localReplyUris(): Set<string> {
  return new Set(composer.local.flatMap((r) => (r.uri ? [r.uri] : [])))
}

let seq = 0

/** Close the composer, show a reply at once, and send. */
export async function submitCompose(deps: SendDeps, target: Target, text: string) {
  const key = `local-${++seq}`
  const parent = target.replyTo
  if (parent) {
    composer.setLocal(
      produce((all) => {
        all.unshift({
          key,
          parentUri: parent.uri,
          text: text.trim(),
          kryphocron: repliesKryphocron(parent) || deps.composeIsKryphocron(),
          status: 'sending',
          createdAt: new Date().toISOString(),
        })
      }),
    )
  }
  composer.drafts.delete(draftKey(target))
  closeComposer()
  try {
    const uris = await sendCompose(deps, target, text)
    if (parent) {
      composer.setLocal((r) => r.key === key, {status: 'sent', uri: uris[0]})
      forgetThread(parent.uri)
      forgetThread(rootOf(parent).uri)
      composer.setSent((n) => n + 1)
    }
    return true
  } catch (e) {
    composer.setLocal((all) => all.filter((r) => r.key !== key))
    composer.drafts.set(draftKey(target), text)
    composer.setError(e instanceof Error ? e.message : String(e))
    composer.setTarget(target)
    return false
  }
}
