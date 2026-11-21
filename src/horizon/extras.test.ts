import {describe, expect, it} from 'vitest'

import type {PostView} from '../types'
import type {Bridge} from './bridge'
import {setSaved} from './extras'

/* Saving a kryphocron post must go to prism, never to the public AppView. */
function fakes() {
  const appviewCalls: unknown[] = []
  const prismCalls: unknown[] = []
  const appviewClient = {
    async call(m: unknown, b: unknown) {
      appviewCalls.push({m, b})
      return {}
    },
  }
  const prismClient = {
    async call(m: unknown, b: unknown) {
      prismCalls.push({m, b})
      return {}
    },
  }
  const bridge = {clients: {did: 'did:plc:me', appviewClient, prismClient}} as unknown as Bridge
  return {bridge, appviewCalls, prismCalls}
}

const post = (uri: string): PostView => ({
  uri,
  cid: 'cid',
  author: {did: 'did:plc:x', handle: 'x.test'},
  record: {text: 't', createdAt: new Date().toISOString()},
  indexedAt: new Date().toISOString(),
})

describe('saving posts', () => {
  it('saves a kryphocron post with prism only', async () => {
    const f = fakes()
    await setSaved(f.bridge, post('at://did:plc:x/tools.kryphocron.feed.postPrivate/k'), true)
    expect(f.appviewCalls).toEqual([])
    expect(f.prismCalls).toHaveLength(1)
    expect(JSON.stringify(f.prismCalls[0])).toContain('tools.kryphocron.feed.postPrivate')
  })

  it('removes a kryphocron save with prism only', async () => {
    const f = fakes()
    await setSaved(f.bridge, post('at://did:plc:x/tools.kryphocron.feed.postPrivate/k'), false)
    expect(f.appviewCalls).toEqual([])
    expect(f.prismCalls).toHaveLength(1)
  })

  it('saves a public post with the AppView', async () => {
    const f = fakes()
    await setSaved(f.bridge, post('at://did:plc:x/app.bsky.feed.post/p'), true)
    expect(f.prismCalls).toEqual([])
    expect(f.appviewCalls).toHaveLength(1)
  })
})
