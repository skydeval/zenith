/*
 * A quote reaches the composer as a link (`https://bsky.app/profile/<name>/
 * hpost/<rkey>` for a hidden post), not as the post's address. Quoting a
 * hidden post makes the new post hidden in the quoted post's group, so
 * every check on a draft's quote reads it through `hiddenQuoteTarget`,
 * which maps a hidden post's link back to its address. The post was shown
 * this session (the quote was started from it), so its address is known.
 *
 * A hidden-post link pasted as text stays a link: it opens only for
 * members of the group.
 */

import {findShownHiddenPost} from './facts'
import {isHiddenPostUri} from './post-uri'
import {UMBRAE_BUILD} from './switch'

const HPOST_PATH = /^\/profile\/([^/]+)\/hpost\/([^/]+)\/?$/

/**
 * The hidden post a draft's quote names, by its address; undefined for no
 * quote, a public one, or a hidden link this session hasn't shown.
 */
export function hiddenQuoteTarget(
  quoteUri: string | undefined,
): string | undefined {
  if (!quoteUri) return undefined
  if (isHiddenPostUri(quoteUri)) return quoteUri
  let path: string
  try {
    path = new URL(quoteUri, 'https://bsky.app').pathname
  } catch {
    return undefined
  }
  const match = HPOST_PATH.exec(path)
  if (!match) return undefined
  let name: string
  try {
    name = decodeURIComponent(match[1])
  } catch {
    return undefined
  }
  return findShownHiddenPost(name, match[2])?.uri
}

/** Whether a draft's quote is a hidden post this build treats as one. */
export function quotesHiddenPost(quoteUri: string | undefined): boolean {
  return UMBRAE_BUILD && hiddenQuoteTarget(quoteUri) !== undefined
}
