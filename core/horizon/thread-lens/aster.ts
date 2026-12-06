/*
 * Aster helpers for a blocked placeholder or quote card: which ones a reveal
 * applies to, and a revealed post drawn as a quoted record.
 *
 * - Only on the placeholder kinds in {@link ASTER_GAP_KINDS}, never on a
 *   kryphocron URI.
 */

import {isPrivatePostUri} from '#/horizon/private/uri'
import {type app} from '#/lexicons'

type PostView = app.bsky.feed.defs.PostView

/** The placeholder kinds a reveal applies to. */
export const ASTER_GAP_KINDS: ReadonlySet<string> = new Set([
  'blocked-by-you',
  'blocking-you',
  'blocked',
  'block-state-unknown',
])

/** Whether the placeholder `uri` of kind `gap` can be revealed. */
export function offersAster(uri: string, gap: string): boolean {
  return ASTER_GAP_KINDS.has(gap) && !isPrivatePostUri(uri)
}

/**
 * Whether a blocked quote card of `uri` can be revealed: a post's URI only
 * (a blocked feed or list card never is), never a kryphocron one.
 */
export function offersAsterQuote(uri: string): boolean {
  return /^at:\/\/did:[^/]+\/app\.bsky\.feed\.post\/[^/]+$/.test(uri)
}

/** A revealed post as the quoted record a quote card draws (`#viewRecord`). */
export function asterQuoteRecord(
  view: PostView,
): app.bsky.embed.record.ViewRecord {
  return {
    $type: 'app.bsky.embed.record#viewRecord',
    uri: view.uri,
    cid: view.cid,
    author: view.author,
    value: view.record,
    labels: view.labels ?? [],
    indexedAt: view.indexedAt,
    embeds: view.embed ? [view.embed] : [],
    likeCount: view.likeCount,
    repostCount: view.repostCount,
    replyCount: view.replyCount,
    quoteCount: view.quoteCount,
  } as unknown as app.bsky.embed.record.ViewRecord
}
