/*
 * Telling hidden posts apart, with nothing but the rules imported, so the
 * stock link and display code can ask without pulling in prism or the
 * session.
 */

import {POST} from './rules/lexicons'
import {SpaceRecordUri} from './rules/uri'
import {UMBRAE_BUILD} from './switch'

/** Whether `uri` is a hidden post's address (a post in an Umbrae group). */
export function isHiddenPostUri(uri: string | undefined): boolean {
  if (!uri) return false
  const parsed = SpaceRecordUri.parse(uri)
  return parsed.ok && parsed.value.collection === POST
}

/**
 * A hidden post's author and own rkey. A hidden address is no `at://`
 * address, so AtUri can't read it.
 */
export function hiddenPostParts(
  uri: string | undefined,
): {author: string; rkey: string} | undefined {
  if (!uri) return undefined
  const parsed = SpaceRecordUri.parse(uri)
  if (!parsed.ok || parsed.value.collection !== POST) return undefined
  return {author: parsed.value.author, rkey: parsed.value.rkey}
}

/**
 * Whether prism serves quotes of hidden posts (Umbrae v0.4.0, prism A-146,
 * live 2026-11-18).
 * Until it does, prism refuses a hidden post quoting another as invalid and
 * shows it nowhere, so Horizon offers no hidden quote. Quoting a public post
 * stays offered.
 */
export const HIDDEN_QUOTES_SERVED = true

/** Whether `uri` is a hidden post this build shows as one. */
export function isHiddenDisplay(uri: string | undefined): boolean {
  return UMBRAE_BUILD && isHiddenPostUri(uri)
}

const HIDDEN_POST_PATH =
  /^\/profile\/[^/]+\/hpost\/[^/]+(\/(liked-by|reposted-by|quotes))?\/?$/

/** Whether `path` is a hidden post's path: `/profile/<name>/hpost/<rkey>`. */
export function isHiddenPostPath(path: string): boolean {
  return UMBRAE_BUILD && HIDDEN_POST_PATH.test(path)
}
