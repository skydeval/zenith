/*
 * A hidden post's thread in the stock thread answer's shape
 * (`app.bsky.unspecced.getPostThreadV2`), so the stock thread screen draws it
 * as it draws a kryphocron thread (`private/thread/fetch.ts`): linear or
 * threaded, sorted, with its reply lines, from the stock traversal.
 *
 * Read from prism's `getPostThread`. Parents above the post get negative
 * depths, the post 0, replies their depth below it. A parent the viewer can't
 * see is the quiet "unavailable" item; a public root is its stock view.
 */

import {type Client} from '@atproto/lex'
import {type AtUriString} from '@atproto/syntax'

import {
  notFoundThread,
  postItem,
  type PrivateThreadResult,
  unavailableItem,
} from '#/horizon/private/thread/fetch'
import {type app} from '#/lexicons'
import {toStockPostViews} from './adapt'
import {UmbraeCallError} from './prism'
import {getHiddenThread} from './read'

export async function fetchHiddenThreadV2(
  clients: {pdsClient: Client; appviewClient: Client},
  anchor: string,
  {sort}: {sort?: string},
): Promise<PrivateThreadResult> {
  let rows
  try {
    rows = await getHiddenThread(clients.pdsClient, anchor, sort)
  } catch (error) {
    // prism answers one NotFound for "doesn't exist" and "can't see".
    if (error instanceof UmbraeCallError && error.error === 'NotFound') {
      return notFoundThread(anchor)
    }
    throw error
  }
  const hidden = rows.flatMap(row => (row.kind === 'hidden' ? [row.post] : []))
  const stock = await toStockPostViews(
    clients.pdsClient,
    clients.appviewClient,
    hidden,
  )
  const byUri = new Map<string, app.bsky.feed.defs.PostView>(
    stock.map(view => [view.uri, view]),
  )
  // The anchor, or a blocked anchor in its place.
  const parents = rows.findIndex(
    (row, i) =>
      (row.kind === 'hidden' && row.role === 'anchor') ||
      (row.kind === 'blocked' && i === rows.length - 1 && row.depth === 0),
  )
  // prism sends no reply count, and the stock traversal draws a reply's line
  // down to its children only when it has one: count each post's direct
  // replies in the thread. A parent's is at least the one below it.
  const replyCounts = new Map<string, number>()
  rows.forEach((row, i) => {
    if (row.kind !== 'hidden') return
    let count = 0
    if (row.role === 'parent') {
      count = 1
    } else {
      for (let j = i + 1; j < rows.length; j++) {
        const next = rows[j]
        // A reply across a block (v0.10.8) counts as a reply too.
        const depth =
          next.kind === 'hidden' || next.kind === 'blocked' ? next.depth : -1
        if (depth <= row.depth) break
        if (depth === row.depth + 1) count++
      }
    }
    replyCounts.set(row.post.uri, count)
  })
  for (const [uri, post] of byUri) {
    const count = replyCounts.get(uri)
    if (count !== undefined) {
      byUri.set(uri, {
        ...post,
        replyCount: Math.max(post.replyCount ?? 0, count),
      })
    }
  }
  const thread = rows.flatMap((row, i) => {
    const depth =
      i < parents
        ? i - parents
        : row.kind === 'hidden' || row.kind === 'blocked'
          ? row.depth
          : 0
    if (row.kind === 'notFound') return [unavailableItem(row.uri, depth)]
    // Across a block (v0.10.8): the stock blocked item, never a notice
    // that the block is hidden.
    if (row.kind === 'blocked') {
      return [
        {
          uri: row.post.uri as AtUriString,
          depth,
          value: {
            $type: 'app.bsky.unspecced.defs#threadItemBlocked',
            author: row.post.author,
          },
        } as app.bsky.unspecced.getPostThreadV2.ThreadItem,
      ]
    }
    if (row.kind === 'public') {
      const post = row.post as app.bsky.feed.defs.PostView | undefined
      return post?.uri ? [postItem(post, depth, {})] : []
    }
    const post = byUri.get(row.post.uri)
    return post ? [postItem(post, depth, {})] : []
  })
  return {thread, hasOtherReplies: false}
}
