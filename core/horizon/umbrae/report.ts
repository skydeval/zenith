/*
 * Reporting hidden posts (and hidden reposts).
 *
 * A hidden post is never reported through the member's PDS: the PDS route
 * would carry its address to a public service, and cairn refuses it there.
 * The report goes straight to cairn (`member-labelers/reports.ts`) with the
 * post as a `hiddenPostRef` subject, and only to labelers that can read it:
 *
 * - a member labeler (an Umbrae moderation labeler), which takes it as is;
 * - the operator's primary labeler (public), which files it on the author's
 *   account with the post attached as hidden evidence.
 *
 * Bluesky's moderation service and any other public labeler can't read a
 * hidden post, so they are never offered, and the reasons that normally go
 * only to Bluesky stay with the labelers that remain. To a public labeler the
 * reporter's text must not name a hidden post (cairn refuses it), so Horizon
 * checks before sending. Pure, with the rules imported only.
 */

import {POST, REPOST} from './rules/lexicons'
import {SpaceRecordUri} from './rules/uri'
import {UMBRAE_BUILD} from './switch'

/** The subject type cairn takes a hidden post or repost as. */
export const HIDDEN_POST_REF = 'tools.cairn.moderation.defs#hiddenPostRef'

/** A hidden post or repost as a report subject. */
export type HiddenPostRef = {
  $type: typeof HIDDEN_POST_REF
  uri: string
  cid?: string
}

/** Whether a report subject's collection is a hidden post or repost. */
export function isHiddenReportSubject(nsid: string | undefined): boolean {
  return nsid === POST || nsid === REPOST
}

function hiddenRecord(uri: string | undefined) {
  if (!UMBRAE_BUILD || !uri) return undefined
  const parsed = SpaceRecordUri.parse(uri)
  if (!parsed.ok || !isHiddenReportSubject(parsed.value.collection)) {
    return undefined
  }
  return parsed.value
}

/**
 * The collection a report on `uri` names when it is a hidden post or repost
 * (it is no `at://` address, so AtUri can't read it).
 */
export function hiddenReportCollection(
  uri: string | undefined,
): string | undefined {
  return hiddenRecord(uri)?.collection
}

/** The hidden post or repost at `uri` as a report subject, if it is one. */
export function hiddenReportRef(
  uri: string | undefined,
  cid?: string,
): HiddenPostRef | undefined {
  if (!uri || !hiddenRecord(uri)) return undefined
  return {$type: HIDDEN_POST_REF, uri, ...(cid ? {cid} : {})}
}

/**
 * The hidden repost at `uri` and who made it, when it is one: what the post
 * menu's "Report repost" reports.
 */
export function hiddenRepostOf(
  uri: string | undefined,
): {uri: string; reposter: string} | undefined {
  const record = hiddenRecord(uri)
  if (!uri || record?.collection !== REPOST) return undefined
  return {uri, reposter: record.author}
}

/**
 * Whether the labeler `did` may be offered a report on a hidden record:
 * a member moderation labeler, or the operator's primary labeler.
 */
export function canReceiveHiddenReport({
  did,
  isMemberLabeler,
  primaryLabeler,
}: {
  did: string
  isMemberLabeler: boolean
  primaryLabeler: string | undefined
}): boolean {
  return isMemberLabeler || (!!primaryLabeler && did === primaryLabeler)
}

/*
 * A hidden record's address names its group (`at:space/…/tools.umbrae.space/…`)
 * or its collection; Horizon's links to it use `/hpost/`.
 */
const HIDDEN_ADDRESS = /tools\.umbrae\.|\/hpost\//i

/** Whether the reporter's `text` names a hidden post (address or link). */
export function namesHiddenPost(text: string | undefined): boolean {
  return !!text && HIDDEN_ADDRESS.test(text)
}
