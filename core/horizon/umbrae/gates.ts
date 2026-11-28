/*
 * Thread gates and post gates on hidden posts (Umbrae v0.4.2):
 * `tools.umbrae.threadgate` and `tools.umbrae.postgate`, by the post's
 * author, in the post's own group (never Only me), at the post's own record
 * key. prism enforces them where posts are shown; nothing stops a reply or
 * quote being written.
 *
 * - A thread gate counts only on a thread's root.
 * - prism marks every post of a gated thread with `viewer.replyDisabled`
 *   (only when the gate has `allow`; false for the root's author), and a
 *   post with a post gate with `viewer.embeddingDisabled`. The root carries
 *   a `threadgate` object, a gated post a `postgate` object.
 * - `getPostGates` (`gate-reads.ts`) reads the gates of up to 25 posts at
 *   once, behind the same check as `getPosts`. A post gate's `detachedEmbeddingUris` is whole
 *   only for the post's author; anyone else sees only their own quotes.
 *   The author reads their own gates from their PDS to edit them.
 *
 * Settings are given in the composer's own terms (`ThreadgateAllowUISetting`,
 * the stock post gate record), so the stock controls drive them.
 */

import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'
import {t} from '@lingui/core/macro'

import {type ThreadgateAllowUISetting} from '#/state/queries/threadgate/types'
import {isHiddenListViewUri} from './lists'
import {deleteSpaceRecord, getSpaceRecord, putSpaceRecord} from './protocol'
import {
  POST,
  POSTGATE,
  RULE_DISABLE,
  RULE_FOLLOWER,
  RULE_FOLLOWING,
  RULE_LIST,
  RULE_MENTION,
  SELF_RKEY,
  THREADGATE,
} from './rules/lexicons'
import {type Postgate, type ReplyRule, type Threadgate} from './rules/social'
import {isCommunitySpace} from './rules/space'
import {SpaceRecordUri} from './rules/uri'
import {Invalid, validateRecord} from './rules/validate'

/** A gate that can't be written; carries a message for the user. */
export class HiddenGateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenGateError'
  }
}

/** Who may quote, as the stock post gate record puts it. */
export type PostgateSetting = {
  embeddingRules?: {$type?: string}[]
  detachedEmbeddingUris?: string[]
}

/** Whether the settings let everybody reply (no thread gate needed). */
export function repliesOpen(settings: ThreadgateAllowUISetting[]): boolean {
  return settings.length === 0 || settings.every(s => s.type === 'everybody')
}

/**
 * The composer's reply settings as Umbrae rules: `undefined` for everybody,
 * an empty list for nobody. A list must be one of the author's hidden lists.
 */
export function replyRules(
  settings: ThreadgateAllowUISetting[],
): Record<string, unknown>[] | undefined {
  if (repliesOpen(settings)) return undefined
  if (settings.some(s => s.type === 'nobody')) return []
  return settings.flatMap((s): Record<string, unknown>[] => {
    switch (s.type) {
      case 'mention':
        return [{$type: RULE_MENTION}]
      case 'following':
        return [{$type: RULE_FOLLOWING}]
      case 'followers':
        return [{$type: RULE_FOLLOWER}]
      case 'list': {
        if (!isHiddenListViewUri(s.list)) {
          throw new HiddenGateError(
            t`Replies to a hidden post can only be limited to your hidden lists.`,
          )
        }
        return [{$type: RULE_LIST, list: s.list.split('/').pop()}]
      }
      default:
        return []
    }
  })
}

/** Umbrae reply rules back in the composer's terms. */
export function replySettings(
  allow: ReplyRule[] | undefined,
  ownerDid: string,
): ThreadgateAllowUISetting[] {
  if (allow === undefined) return [{type: 'everybody'}]
  if (allow.length === 0) return [{type: 'nobody'}]
  return allow.map((rule): ThreadgateAllowUISetting => {
    switch (rule.kind) {
      case 'mention':
        return {type: 'mention'}
      case 'following':
        return {type: 'following'}
      case 'follower':
        return {type: 'followers'}
      case 'list':
        return {
          type: 'list',
          list: `at://${ownerDid}/tools.umbrae.list/${rule.list}`,
        }
    }
  })
}

/** Whether quoting is turned off in a stock post gate setting. */
export function quotesDisabled(setting: PostgateSetting | undefined): boolean {
  return !!setting?.embeddingRules?.some(
    rule => rule.$type === 'app.bsky.feed.postgate#disableRule',
  )
}

function gateUri(post: SpaceRecordUri, collection: string) {
  if (post.collection !== POST) {
    throw new HiddenGateError(t`Only a post can be gated.`)
  }
  if (post.space.skey === SELF_RKEY) {
    throw new HiddenGateError(t`Posts only you can see can’t be gated.`)
  }
  const uri = post.space.record(post.author, collection, post.rkey)
  if (!uri.ok) throw new HiddenGateError(t`That post can’t be gated.`)
  return uri.value
}

/**
 * Whether `allow` uses a rule that admits nobody in a community (v0.8.0):
 * the community's app holds only community spaces and public data, so
 * followers-only, list and hidden-follow rules can't be checked there.
 * Only mentions and public follows work.
 */
export function communityRulesOk(
  allow: Record<string, unknown>[] | undefined,
): boolean {
  return !(allow ?? []).some(
    rule => rule.$type === RULE_FOLLOWER || rule.$type === RULE_LIST,
  )
}

/** A thread gate record for `post`; validated. */
export function threadgateRecord(
  post: SpaceRecordUri,
  {
    allow,
    hiddenReplies = [],
  }: {allow: Record<string, unknown>[] | undefined; hiddenReplies?: string[]},
  now = new Date(),
): {uri: SpaceRecordUri; record: Record<string, unknown>} {
  const uri = gateUri(post, THREADGATE)
  if (isCommunitySpace(post.space) && !communityRulesOk(allow)) {
    throw new HiddenGateError(
      t`In a community, replies can only be limited to people you mention or follow.`,
    )
  }
  const record: Record<string, unknown> = {
    $type: THREADGATE,
    post: post.toString(),
    ...(allow !== undefined ? {allow} : {}),
    ...(hiddenReplies.length ? {hiddenReplies} : {}),
    createdAt: toDatetimeString(now),
  }
  checked(uri, record)
  return {uri, record}
}

/** A post gate record for `post`; validated. */
export function postgateRecord(
  post: SpaceRecordUri,
  {
    disableQuotes,
    detachedEmbeddingUris = [],
  }: {disableQuotes: boolean; detachedEmbeddingUris?: string[]},
  now = new Date(),
): {uri: SpaceRecordUri; record: Record<string, unknown>} {
  const uri = gateUri(post, POSTGATE)
  const record: Record<string, unknown> = {
    $type: POSTGATE,
    post: post.toString(),
    ...(disableQuotes ? {embeddingRules: [{$type: RULE_DISABLE}]} : {}),
    ...(detachedEmbeddingUris.length ? {detachedEmbeddingUris} : {}),
    createdAt: toDatetimeString(now),
  }
  checked(uri, record)
  return {uri, record}
}

function checked(uri: SpaceRecordUri, record: Record<string, unknown>) {
  try {
    validateRecord(uri, record)
  } catch (error) {
    if (error instanceof Invalid) {
      throw new HiddenGateError(t`That gate can’t be saved.`)
    }
    throw error
  }
}

async function put(
  pdsClient: Client,
  {uri, record}: {uri: SpaceRecordUri; record: Record<string, unknown>},
) {
  await putSpaceRecord(pdsClient, {
    space: uri.space.toString(),
    repo: uri.author,
    collection: uri.collection,
    rkey: uri.rkey,
    record,
  })
}

async function remove(pdsClient: Client, uri: SpaceRecordUri) {
  await deleteSpaceRecord(pdsClient, {
    space: uri.space.toString(),
    repo: uri.author,
    collection: uri.collection,
    rkey: uri.rkey,
  })
}

function ownPost(pdsClient: Client, postUri: string): SpaceRecordUri {
  const post = SpaceRecordUri.parse(postUri)
  if (!post.ok || post.value.author !== pdsClient.assertDid) {
    throw new HiddenGateError(t`Only the post’s author can change who replies.`)
  }
  return post.value
}

/**
 * The gates a new hidden post gets from the composer's settings: a thread
 * gate on a thread's root only, a post gate on any post. Nothing for open
 * settings, or in Only me. Validated, not written.
 */
export function composeGates(
  post: SpaceRecordUri,
  {
    isRoot,
    threadgate,
    postgate,
  }: {
    isRoot: boolean
    threadgate: ThreadgateAllowUISetting[] | undefined
    postgate: PostgateSetting | undefined
  },
  now = new Date(),
) {
  const out: {uri: SpaceRecordUri; record: Record<string, unknown>}[] = []
  // Only me: nobody else can reply or quote, and gates aren't allowed there.
  if (post.space.skey === SELF_RKEY) return out
  if (isRoot && threadgate && !repliesOpen(threadgate)) {
    out.push(threadgateRecord(post, {allow: replyRules(threadgate)}, now))
  }
  if (quotesDisabled(postgate)) {
    out.push(postgateRecord(post, {disableQuotes: true}, now))
  }
  return out
}

/** Write gates built by `composeGates`. */
export async function writeGates(
  pdsClient: Client,
  gates: {uri: SpaceRecordUri; record: Record<string, unknown>}[],
) {
  for (const gate of gates) await put(pdsClient, gate)
}

/** The author's own gates on one of their hidden posts, from their PDS. */
export async function readOwnHiddenGates(
  pdsClient: Client,
  postUri: string,
): Promise<{threadgate?: Threadgate; postgate?: Postgate}> {
  const post = ownPost(pdsClient, postUri)
  const read = async (collection: string) => {
    const uri = gateUri(post, collection)
    try {
      const answer = await getSpaceRecord(pdsClient, {
        space: uri.space.toString(),
        repo: uri.author,
        collection,
        rkey: uri.rkey,
      })
      return answer.value ? validateRecord(uri, answer.value) : undefined
    } catch {
      return undefined
    }
  }
  const [thread, quote] = await Promise.all([read(THREADGATE), read(POSTGATE)])
  return {
    ...(thread?.kind === 'threadgate' ? {threadgate: thread.threadgate} : {}),
    ...(quote?.kind === 'postgate' ? {postgate: quote.postgate} : {}),
  }
}

/**
 * Set who may reply to one of the viewer's own hidden thread roots.
 * Everybody, with no hidden replies, removes the gate.
 */
export async function setHiddenThreadgate(
  pdsClient: Client,
  postUri: string,
  settings: ThreadgateAllowUISetting[],
  hiddenReplies: string[] = [],
) {
  const post = ownPost(pdsClient, postUri)
  if (repliesOpen(settings) && hiddenReplies.length === 0) {
    await remove(pdsClient, gateUri(post, THREADGATE))
    return
  }
  await put(
    pdsClient,
    threadgateRecord(post, {allow: replyRules(settings), hiddenReplies}),
  )
}

/**
 * Set quoting on one of the viewer's own hidden posts. Quotes allowed, with
 * none detached, removes the gate.
 */
export async function setHiddenPostgate(
  pdsClient: Client,
  postUri: string,
  {
    disableQuotes,
    detachedEmbeddingUris = [],
  }: {disableQuotes: boolean; detachedEmbeddingUris?: string[]},
) {
  const post = ownPost(pdsClient, postUri)
  if (!disableQuotes && detachedEmbeddingUris.length === 0) {
    await remove(pdsClient, gateUri(post, POSTGATE))
    return
  }
  await put(
    pdsClient,
    postgateRecord(post, {disableQuotes, detachedEmbeddingUris}),
  )
}

/** Who may reply to a gated thread, as its root's view shows it. */
export type ShownReplyRule = 'mention' | 'following' | 'follower' | 'list'

/**
 * Who may reply, from the `threadgate` prism puts on a gated thread's root:
 * `undefined` for no gate (or one prism couldn't read), an empty list for
 * nobody. prism cuts a list rule down to its type, so a list isn't named.
 */
export function shownReplyRules(view: {
  threadgate?: unknown
}): ShownReplyRule[] | undefined {
  const gate = view.threadgate as {record?: {allow?: unknown}} | undefined
  const allow = gate?.record?.allow
  if (!gate?.record || allow === undefined) return undefined
  if (!Array.isArray(allow)) return []
  const byType: Record<string, ShownReplyRule> = {
    [RULE_MENTION]: 'mention',
    [RULE_FOLLOWING]: 'following',
    [RULE_FOLLOWER]: 'follower',
    [RULE_LIST]: 'list',
  }
  return allow.flatMap(rule => {
    const type = (rule as {$type?: unknown} | null)?.$type
    const shown = typeof type === 'string' ? byType[type] : undefined
    return shown ? [shown] : []
  })
}

/** What a hidden post's view says the viewer may do (prism's gate marks). */
export function hiddenGateMarks(view: {
  viewer?: {replyDisabled?: unknown; embeddingDisabled?: unknown}
}): {replyDisabled: boolean; embeddingDisabled: boolean} {
  return {
    replyDisabled: view.viewer?.replyDisabled === true,
    embeddingDisabled: view.viewer?.embeddingDisabled === true,
  }
}

/** A post gate as a view shows it. */
export type ShownPostgate = {
  quotesDisabled: boolean
  /** Quotes detached from the post (for others, only their own). */
  detachedEmbeddingUris: string[]
}

/**
 * The post gate prism puts on a gated post's view, or gives in
 * `getPostGates`; `undefined` for none (or one it couldn't read).
 */
export function shownPostgate(view: {
  postgate?: unknown
}): ShownPostgate | undefined {
  const gate = view.postgate as
    | {record?: {embeddingRules?: unknown; detachedEmbeddingUris?: unknown}}
    | undefined
  const record = gate?.record
  if (!record || typeof record !== 'object') return undefined
  const rules = Array.isArray(record.embeddingRules)
    ? record.embeddingRules
    : []
  const detached = Array.isArray(record.detachedEmbeddingUris)
    ? record.detachedEmbeddingUris.filter(
        (u): u is string => typeof u === 'string',
      )
    : []
  return {
    quotesDisabled: rules.some(
      r => (r as {$type?: unknown} | null)?.$type === RULE_DISABLE,
    ),
    detachedEmbeddingUris: detached,
  }
}
