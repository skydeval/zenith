import {describe, expect, it, vi} from 'vitest'

/*
 * Umbrae replies under public posts: each post's Umbrae replies go in after
 * its own subtree, a level below it, and its reply count includes them.
 */

const slow = vi.hoisted(() => ({ms: 0}))

vi.mock('#/horizon/routing/current-clients', () => ({
  getCurrentClients: () => ({did: 'did:plc:me', pdsClient: {}, appviewClient: {}}),
}))
vi.mock('#/horizon/umbrae/gate', () => ({
  prismServesUmbrae: () => true,
  umbraeGranted: () => Promise.resolve(true),
  umbraeReadable: () => Promise.resolve(true),
}))
vi.mock('#/horizon/umbrae/adapt', () => ({
  toStockPostViews: (_p: unknown, _a: unknown, views: Array<{uri: string}>) => Promise.resolve(views.map((view) => ({uri: view.uri}))),
}))
vi.mock('#/horizon/private/thread/fetch', () => ({
  postItem: (post: {uri: string}, depth: number) => ({uri: post.uri, depth}),
}))

const GROUP = 'at:space/did:plc:g/tools.umbrae.space/3mbbbbbbbbbb2'
const umbrae = (rkey: string) => `${GROUP}/did:plc:g/tools.umbrae.post/${rkey}`
const pub = (rkey: string) => `at://did:plc:p/app.bsky.feed.post/${rkey}`
const node = (uri: string, replies: object[] = []) => ({
  post: {uri, cid: 'bafy', author: {did: 'did:plc:g', handle: 'g.test'}, record: {}, indexedAt: '2026-11-18T00:00:00Z', space: GROUP},
  replies,
})

vi.mock('#/horizon/umbrae/prism', () => ({
  UMBRAE_METHODS: {getReplies: 'getReplies', getReplyCounts: 'getReplyCounts'},
  umbraeCall: async (_client: unknown, lxm: string, init: {body: {uri?: string}}) => {
    if (slow.ms) await new Promise((r) => setTimeout(r, slow.ms))
    if (lxm === 'getReplyCounts') return {counts: {[pub('P')]: 1, [pub('A')]: 1}}
    const replies = init.body.uri === pub('P') ? [node(umbrae('3mcccccccccc2'), [node(umbrae('3mcccccccccc3'))])] : [node(umbrae('3mcccccccccc4'))]
    return {replies}
  },
}))

import {withHiddenBranches} from '#/horizon/umbrae/branches'

const item = (uri: string, depth: number) => ({
  uri,
  depth,
  value: {$type: 'app.bsky.unspecced.defs#threadItemPost', post: {uri, replyCount: 1}},
})
type Result = {thread: Array<{uri: string; depth: number; value: unknown}>}
const thread = () => ({thread: [item(pub('P'), 0), item(pub('A'), 1), item(pub('A1'), 2), item(pub('B'), 1)]}) as Result as never
const shape = (out: Result) => out.thread.map((row) => [row.uri.split('/').pop(), row.depth])
const MERGED = [
  ['P', 0],
  ['A', 1],
  ['A1', 2],
  ['3mcccccccccc4', 2],
  ['B', 1],
  ['3mcccccccccc2', 1],
  ['3mcccccccccc3', 2],
]

describe('withHiddenBranches', () => {
  it("puts each post's Umbrae replies after its own subtree", async () => {
    const out: Result = await withHiddenBranches(pub('P'), thread())
    expect(shape(out)).toEqual(MERGED)
    expect((out.thread[0].value as {post: {replyCount: number}}).post.replyCount).toBe(2)
  })

  it("leaves an Umbrae post's own thread as it is", async () => {
    const result = {thread: [item(umbrae('3mcccccccccc5'), 0)]} as never
    expect(await withHiddenBranches(umbrae('3mcccccccccc5'), result)).toBe(result)
  })

  it('answers at the deadline, and hands the merge on when it comes', async () => {
    slow.ms = 30
    try {
      const result = thread()
      const late = new Promise<Result>((resolve) => {
        void withHiddenBranches(pub('P'), result, {deadlineMs: 10, onLate: resolve}).then((first) => expect(first).toBe(result))
      })
      expect(shape(await late)).toEqual(MERGED)
    } finally {
      slow.ms = 0
    }
  })
})
