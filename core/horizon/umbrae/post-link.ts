/*
 * Opening a hidden post from its link, `/profile/<author>/hpost/<rkey>`,
 * when this session hasn't shown it (a reload, a link opened in a new tab).
 *
 * The link never names the post's group, so prism is asked: the reader's
 * groups (`getSpaces`), the post's address built in each, and one `getPosts`
 * for them all. prism answers only the one that exists and that the reader
 * may see now, so nothing is kept on the device and a post the reader has
 * lost access to stays closed. The addresses go only to prism, in a POST
 * body, as every hidden read does.
 */

import {type Client} from '@atproto/lex'

import {UMBRAE_METHODS, umbraeCall} from './prism'
import {getHiddenPosts, type HiddenPostView} from './read'
import {POST} from './rules/lexicons'
import {SpaceRef} from './rules/uri'

/** The groups in a `getSpaces` answer, as group refs. */
export function spacesIn(answer: unknown): SpaceRef[] {
  const list = (answer as {spaces?: unknown} | null)?.spaces
  if (!Array.isArray(list)) return []
  return list.flatMap(entry => {
    const uri =
      typeof entry === 'string'
        ? entry
        : ((entry as {uri?: unknown; space?: unknown} | null)?.uri ??
          (entry as {space?: unknown} | null)?.space)
    if (typeof uri !== 'string') return []
    const parsed = SpaceRef.parse(uri)
    return parsed.ok ? [parsed.value] : []
  })
}

/** The address the post `rkey` by `author` would have in each group. */
export function candidateAddresses(
  spaces: SpaceRef[],
  author: string,
  rkey: string,
): string[] {
  return spaces.flatMap(space => {
    const record = space.record(author, POST, rkey)
    return record.ok ? [record.value.toString()] : []
  })
}

/**
 * The hidden post `rkey` by `author` (a DID), from whichever of the reader's
 * groups holds it, or `undefined` when none does (or the reader can't see it).
 */
export async function findHiddenPostByLink(
  pdsClient: Client,
  author: string,
  rkey: string,
): Promise<HiddenPostView | undefined> {
  const answer = await umbraeCall<unknown>(
    pdsClient,
    UMBRAE_METHODS.getSpaces,
    {method: 'GET'},
  )
  const candidates = candidateAddresses(spacesIn(answer), author, rkey)
  if (candidates.length === 0) return undefined
  const posts = await getHiddenPosts(pdsClient, candidates)
  return posts.find(post => candidates.includes(post.uri))
}
