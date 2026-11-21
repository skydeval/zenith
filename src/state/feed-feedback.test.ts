import {describe, expect, it} from 'vitest'

import {sendFeedback, takesFeedback} from './feed-feedback'

const DISCOVER = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot'

describe('feed feedback', () => {
  it('is offered by feeds that take interactions, and by Discover', () => {
    expect(takesFeedback({uri: 'at://did:plc:x/app.bsky.feed.generator/f', did: 'did:web:fg.test', acceptsInteractions: true})).toBe(true)
    expect(takesFeedback({uri: DISCOVER, did: 'did:web:discover.bsky.app'})).toBe(true)
    expect(takesFeedback({uri: 'at://did:plc:x/app.bsky.feed.generator/f', did: 'did:web:fg.test'})).toBe(false)
    expect(takesFeedback({uri: DISCOVER})).toBe(false)
  })

  it('goes to the feed generator, naming the post, the feed and its context', async () => {
    const calls: unknown[] = []
    const bridge = {clients: {appviewClient: {call: async (...args: unknown[]) => void calls.push(args)}}} as never
    await sendFeedback(bridge, {uri: DISCOVER, proxyDid: 'did:web:discover.bsky.app'}, {
      item: 'at://did:plc:a/app.bsky.feed.post/1',
      event: 'app.bsky.feed.defs#requestLess',
      feedContext: 'ctx',
      reqId: 'r1',
    })
    const [, body, opts] = calls[0] as [unknown, {interactions: unknown[]; feed: string}, {service: string}]
    expect(body.feed).toBe(DISCOVER)
    expect(body.interactions).toEqual([{item: 'at://did:plc:a/app.bsky.feed.post/1', event: 'app.bsky.feed.defs#requestLess', feedContext: 'ctx', reqId: 'r1'}])
    expect(opts.service).toBe('did:web:discover.bsky.app#bsky_fg')
  })
})
