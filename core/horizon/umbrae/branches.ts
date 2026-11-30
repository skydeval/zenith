/*
 * Umbrae replies under public and kryphocron posts, in their threads,
 * merged as kryphocron's own branches are merged into public threads. After
 * a thread's stock (or kryphocron) answer, prism is asked which of its posts
 * have Umbrae replies the reader may see (`getReplyCounts`), those are read
 * (`getReplies`), and each post's Umbrae replies go in after its own
 * replies, a level below it. The post's reply
 * count includes them, so the stock reply lines join up.
 *
 * The thread never waits on it for long: past the deadline, or on any
 * failure, the answer stands as it was. An Umbrae post's own thread comes
 * from prism already, with all its replies.
 */

import {postItem} from '#/horizon/private/thread/fetch'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {toStockPostViews} from './adapt'
import {prismServesUmbrae, umbraeReadable} from './gate'
import {isHiddenPostUri} from './post-uri'
import {UMBRAE_METHODS, umbraeCall} from './prism'
import {feedPosts, type HiddenPostView} from './read'

type ThreadItem = app.bsky.unspecced.getPostThreadV2.ThreadItem

/** How long a thread waits for its Umbrae replies. */
export const HIDDEN_BRANCHES_DEADLINE_MS = 2_000

/** prism's limit on one `getReplyCounts` call. */
const COUNTS_LIMIT = 50

type ReplyNode = {post?: unknown; replies?: ReplyNode[]}

/** A post's Umbrae replies, depth first, each with its depth below it. */
function flatten(
  nodes: ReplyNode[] | undefined,
  depth = 1,
): {view: HiddenPostView; depth: number}[] {
  const out: {view: HiddenPostView; depth: number}[] = []
  for (const node of nodes ?? []) {
    const [view] = feedPosts([node.post])
    if (!view) continue
    out.push({view, depth})
    out.push(...flatten(node.replies, depth + 1))
  }
  return out
}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error('deadline')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

async function merge<R extends {thread: ThreadItem[]}>(result: R): Promise<R> {
  const clients = getCurrentClients()
  if (!clients || !prismServesUmbrae(clients.did)) return result
  if (!(await umbraeReadable(clients.did, clients.pdsClient))) return result

  const posts = result.thread.filter(
    item =>
      item.depth >= 0 &&
      bsky.isType(app.bsky.unspecced.defs.threadItemPost, item.value) &&
      !isHiddenPostUri(item.uri),
  )
  const uris = posts.map(item => item.uri as string).slice(0, COUNTS_LIMIT)
  if (uris.length === 0) return result

  const {counts} = await umbraeCall<{counts?: Record<string, number>}>(
    clients.pdsClient,
    UMBRAE_METHODS.getReplyCounts,
    {method: 'POST', body: {uris}},
  )
  const withReplies = uris.filter(uri => (counts?.[uri] ?? 0) > 0)
  if (withReplies.length === 0) return result

  const branches = await Promise.all(
    withReplies.map(async uri => {
      const answer = await umbraeCall<{replies?: ReplyNode[]}>(
        clients.pdsClient,
        UMBRAE_METHODS.getReplies,
        {method: 'POST', body: {uri}},
      )
      return {uri, rows: flatten(answer.replies)}
    }),
  )
  const stock = await toStockPostViews(
    clients.pdsClient,
    clients.appviewClient,
    branches.flatMap(branch => branch.rows.map(row => row.view)),
  )
  const byUri = new Map<string, app.bsky.feed.defs.PostView>(
    stock.map(view => [view.uri, view]),
  )
  const under = new Map(branches.map(branch => [branch.uri, branch.rows]))

  // Each post's Umbrae replies after its own subtree, a level below it.
  const out: ThreadItem[] = []
  const pending: {endsAbove: number; items: ThreadItem[]}[] = []
  const flush = (depth: number) => {
    while (pending.length && pending[pending.length - 1].endsAbove >= depth) {
      out.push(...pending.pop()!.items)
    }
  }
  for (const item of result.thread) {
    flush(item.depth)
    const rows = under.get(item.uri)
    if (
      rows?.length &&
      bsky.isType(app.bsky.unspecced.defs.threadItemPost, item.value)
    ) {
      const post = item.value.post
      const added = rows.filter(row => row.depth === 1).length
      out.push({
        ...item,
        value: {
          ...item.value,
          post: {...post, replyCount: (post.replyCount ?? 0) + added},
        },
      })
      pending.push({
        endsAbove: item.depth,
        items: rows.flatMap(row => {
          const view = byUri.get(row.view.uri)
          return view ? [postItem(view, item.depth + row.depth, {})] : []
        }),
      })
    } else {
      out.push(item)
    }
  }
  flush(-Infinity)
  return {...result, thread: out}
}

/**
 * `result` with the Umbrae replies the reader may see merged under their
 * parents, or `result` as it was when Umbrae is off, past the deadline, or
 * on any failure. A merge that comes after the deadline still goes to
 * `onLate`, so a shown thread can take it in.
 */
export async function withHiddenBranches<R extends {thread: ThreadItem[]}>(
  anchor: string | undefined,
  result: R,
  opts: {deadlineMs?: number; onLate?: (merged: R) => void} = {},
): Promise<R> {
  if (!anchor || isHiddenPostUri(anchor)) return result
  const merging = merge(result)
  try {
    return await withDeadline(merging, opts.deadlineMs ?? HIDDEN_BRANCHES_DEADLINE_MS)
  } catch {
    if (opts.onLate) {
      merging.then(
        merged => merged !== result && opts.onLate?.(merged),
        () => {},
      )
    }
    return result
  }
}
