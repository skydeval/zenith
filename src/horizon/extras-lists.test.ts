import {describe, expect, it, vi} from 'vitest'

const prism = vi.hoisted(() => ({calls: [] as string[]}))
vi.mock('#/horizon/private/api/interactions', () => ({
  fetchPrivateLikesPage: async (uri: string) => {
    prism.calls.push(`likes ${uri}`)
    return {uri, likes: [{actor: {did: 'did:plc:a', handle: 'a.test'}}]}
  },
  fetchPrivateRepostedByPage: async (uri: string) => {
    prism.calls.push(`reposts ${uri}`)
    return {uri, repostedBy: [{did: 'did:plc:b', handle: 'b.test'}]}
  },
  fetchPrivateQuotesPage: async (uri: string) => {
    prism.calls.push(`quotes ${uri}`)
    return {uri, posts: [{uri: 'at://q'}]}
  },
}))

import type {Bridge} from './bridge'
import {likedBy, quotes, repostedBy} from './extras'
import {postUri} from '../lib/paths'

/* A kryphocron post's lists come from prism, never the public AppView. */
function fakes() {
  const appviewCalls: unknown[] = []
  const appviewClient = {
    async call(m: unknown, b: unknown) {
      appviewCalls.push({m, b})
      return {likes: [], repostedBy: [], posts: []}
    },
  }
  const bridge = {clients: {did: 'did:plc:me', appviewClient, prismClient: appviewClient}} as unknown as Bridge
  return {bridge, appviewCalls}
}

describe('post lists', () => {
  it('reads a kryphocron post’s likes, reposts and quotes from prism', async () => {
    const f = fakes()
    prism.calls.length = 0
    const uri = postUri('did:plc:x', 'k', true)
    expect(uri).toBe('at://did:plc:x/tools.kryphocron.feed.postPrivate/k')
    expect((await likedBy(f.bridge, uri)).items.map((p) => p.handle)).toEqual(['a.test'])
    expect((await repostedBy(f.bridge, uri)).items.map((p) => p.handle)).toEqual(['b.test'])
    expect((await quotes(f.bridge, uri)).feed).toHaveLength(1)
    expect(prism.calls).toHaveLength(3)
    expect(f.appviewCalls).toEqual([])
  })

  it('reads a public post’s lists from the AppView', async () => {
    const f = fakes()
    prism.calls.length = 0
    const uri = postUri('did:plc:x', 'p')
    await likedBy(f.bridge, uri)
    await repostedBy(f.bridge, uri)
    await quotes(f.bridge, uri)
    expect(prism.calls).toEqual([])
    expect(f.appviewCalls).toHaveLength(3)
  })
})
