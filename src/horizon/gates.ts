import type {Client} from '@atproto/lex'

import {createPostgateRecord, mergePostgateRecords} from '#/state/queries/postgate/util'
import {
  createThreadgateRecord,
  mergeThreadgateRecords,
  threadgateAllowUISettingToAllowRecordValue,
  threadgateRecordToAllowUISetting,
} from '#/state/queries/threadgate/util'

import {com} from '../lexicons'
import {type AllowSetting, QUOTES_DISABLED} from '../lib/settings-edits'

/*
 * A post's threadgate and postgate, read and written through the core
 * upserts (`upsertThreadgate`, `upsertPostgate`) and record
 * helpers: hide a reply for everyone, detach a quote of your post, and edit
 * a post's interaction settings after posting. Public posts only;
 * kryphocron threads keep their gates with prism.
 */
const THREADGATE = 'app.bsky.feed.threadgate'
const POSTGATE = 'app.bsky.feed.postgate'
export const MAX_HIDDEN_REPLIES = 300

type Gate = {post: string; [k: string]: unknown}
type Threadgate = Gate & {allow?: unknown[]; hiddenReplies?: string[]}
type Postgate = Gate & {detachedEmbeddingUris?: string[]; embeddingRules?: Array<{$type: string}>}

function rkeyOf(uri: string) {
  return uri.split('/').pop()!
}

function notFound(e: unknown) {
  const err = e as {error?: string; message?: string}
  return err?.error === 'RecordNotFound' || /could not locate record|not found/i.test(err?.message ?? '')
}

async function readGate<T>(pds: Client, collection: string, postUri: string): Promise<T | null> {
  const repo = postUri.split('/')[2]!
  try {
    const res = (await pds.call(com.atproto.repo.getRecord, {repo: repo as never, collection: collection as never, rkey: rkeyOf(postUri)})) as unknown as {value?: T}
    return res.value ?? null
  } catch (e) {
    if (notFound(e)) return null
    throw e
  }
}

async function writeGate(pds: Client, did: string, collection: string, postUri: string, record: unknown) {
  await pds.call(com.atproto.repo.putRecord, {repo: did as never, collection: collection as never, rkey: rkeyOf(postUri), record: record as never})
}

/** Hide or show `replyUri` for everyone under your thread `rootUri`. */
export async function setReplyHidden(pds: Client, did: string, rootUri: string, replyUri: string, hide: boolean) {
  const prev = await readGate<Threadgate>(pds, THREADGATE, rootUri)
  let next: Threadgate | undefined
  if (prev) {
    next = hide
      ? (mergeThreadgateRecords(prev as never, {hiddenReplies: [replyUri]}) as unknown as Threadgate)
      : {...prev, hiddenReplies: (prev.hiddenReplies ?? []).filter((u) => u !== replyUri)}
  } else if (hide) {
    next = createThreadgateRecord({post: rootUri, hiddenReplies: [replyUri]} as never) as unknown as Threadgate
  }
  if (!next) return
  if ((next.hiddenReplies?.length ?? 0) > MAX_HIDDEN_REPLIES) throw new Error(`You can hide up to ${MAX_HIDDEN_REPLIES} replies in a thread.`)
  await writeGate(pds, did, THREADGATE, rootUri, createThreadgateRecord({post: rootUri, allow: next.allow, hiddenReplies: next.hiddenReplies ?? []} as never))
}

/** Detach (or reattach) the post `quotingUri` from your post `quotedUri`. */
export async function setQuoteDetached(pds: Client, did: string, quotedUri: string, quotingUri: string, detach: boolean) {
  const prev = await readGate<Postgate>(pds, POSTGATE, quotedUri)
  let next: unknown
  if (prev) {
    next = detach
      ? mergePostgateRecords(prev as never, {detachedEmbeddingUris: [quotingUri]})
      : {...prev, detachedEmbeddingUris: (prev.detachedEmbeddingUris ?? []).filter((u) => u !== quotingUri)}
  } else if (detach) {
    next = createPostgateRecord({post: quotedUri, detachedEmbeddingUris: [quotingUri]} as never)
  }
  if (next) await writeGate(pds, did, POSTGATE, quotedUri, next)
}

/** The post's own reply and quote settings, as written (no gate: anyone, quotes on). */
export async function readInteraction(pds: Client, postUri: string): Promise<{allow: AllowSetting[]; quotes: boolean}> {
  const [tg, pg] = await Promise.all([readGate<Threadgate>(pds, THREADGATE, postUri), readGate<Postgate>(pds, POSTGATE, postUri)])
  return {
    allow: tg ? (threadgateRecordToAllowUISetting(tg as never) as AllowSetting[]) : [{type: 'everybody'}],
    quotes: !(pg?.embeddingRules ?? []).some((r) => r.$type === QUOTES_DISABLED),
  }
}

/**
 * Write the post's reply and quote settings, keeping its hidden replies and
 * detached quotes. `allow` left out (a reply) writes the quote setting only.
 */
export async function writeInteraction(pds: Client, did: string, postUri: string, allow: AllowSetting[] | undefined, quotes: boolean) {
  const [tg, pg] = await Promise.all([readGate<Threadgate>(pds, THREADGATE, postUri), readGate<Postgate>(pds, POSTGATE, postUri)])
  if (allow) await writeGate(
    pds,
    did,
    THREADGATE,
    postUri,
    createThreadgateRecord({post: postUri, allow: threadgateAllowUISettingToAllowRecordValue(allow as never), hiddenReplies: tg?.hiddenReplies ?? []} as never),
  )
  await writeGate(
    pds,
    did,
    POSTGATE,
    postUri,
    createPostgateRecord({
      post: postUri,
      detachedEmbeddingUris: pg?.detachedEmbeddingUris ?? [],
      embeddingRules: quotes ? [] : [{$type: QUOTES_DISABLED}],
    } as never),
  )
}

/*
 * Umbrae: an Umbrae post's own reply and quote settings, read from and
 * written to its group on your server by the shared `umbrae/gates.ts`. Replies
 * can be limited only to your Umbrae lists; a post in Only me has no gates.
 */
export async function readHiddenInteraction(pds: Client, did: string, postUri: string): Promise<{allow: AllowSetting[]; quotes: boolean}> {
  const {readOwnHiddenGates, replySettings} = await import('#/horizon/umbrae/gates')
  const {threadgate, postgate} = await readOwnHiddenGates(pds, postUri)
  return {allow: replySettings(threadgate?.allow, did) as AllowSetting[], quotes: !postgate?.disableQuotes}
}

export async function writeHiddenInteraction(pds: Client, postUri: string, allow: AllowSetting[] | undefined, quotes: boolean) {
  const {readOwnHiddenGates, setHiddenPostgate, setHiddenThreadgate} = await import('#/horizon/umbrae/gates')
  const {threadgate, postgate} = await readOwnHiddenGates(pds, postUri)
  if (allow) await setHiddenThreadgate(pds, postUri, allow as never, (threadgate?.hiddenReplies ?? []).map(String))
  await setHiddenPostgate(pds, postUri, {disableQuotes: !quotes, detachedEmbeddingUris: (postgate?.detachedEmbeddingUris ?? []).map(String)})
}
