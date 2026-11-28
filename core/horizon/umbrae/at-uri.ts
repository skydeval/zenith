/*
 * Stock code reads post addresses with `new AtUri(uri)`, which throws on a
 * hidden post's `at:space/…` address (Umbrae v0.5.0). `atUriOf` reads any
 * post address: a hidden record comes back as an AtUri whose host,
 * collection and rkey are the record's own (author, collection, rkey) and
 * whose string form stays the hidden address, so cache lookups that compare
 * `href` with a post's `uri` still find hidden posts. Everything else is
 * `new AtUri(uri)` as before.
 *
 * Links must still go through `postRkey`/`postSegment` (`private/uri.ts`):
 * the rkey here is right, but a hidden post's path is `/hpost/`, not
 * `/post/`.
 */

import {AtUri, type AtUriString} from '@atproto/syntax'

import {isSpaceUri, SpaceRecordUri} from './rules/uri'

class HiddenAtUri extends AtUri {
  private readonly hidden: AtUriString

  constructor(hidden: string, record: SpaceRecordUri) {
    super(`at://${record.author}/${record.collection}/${record.rkey}`)
    // Not an at:// address; typed as one so stock code can compare it with `post.uri`
    this.hidden = hidden as AtUriString
  }

  override get href(): AtUriString {
    return this.hidden
  }

  override toString(): AtUriString {
    return this.hidden
  }
}

/** Whether `uri` is a space or space-record address (either form). */
export function isHiddenAddress(uri: string | undefined): boolean {
  return !!uri && isSpaceUri(uri)
}

/**
 * `new AtUri(uri)`, reading a hidden record's address as its author,
 * collection and rkey (its string form unchanged). Throws, as AtUri does,
 * on anything that is neither.
 */
export function atUriOf(uri: string): AtUri {
  if (isSpaceUri(uri)) {
    const parsed = SpaceRecordUri.parse(uri)
    if (parsed.ok) return new HiddenAtUri(uri, parsed.value)
  }
  return new AtUri(uri)
}
