import {createSignal} from 'solid-js'
import {describe, expect, it} from 'vitest'

import type {Bridge} from './bridge'
import {profileTabDesc, wrappedFeed} from './feeds'

function bridgeWithoutSource(): Bridge {
  const [source] = createSignal(undefined)
  return {source} as unknown as Bridge
}

describe('feed wrapping without a kryphocron source', () => {
  it('passes a plain feed through unchanged', async () => {
    const calls: Array<string | undefined> = []
    const read = wrappedFeed(bridgeWithoutSource(), 'feedgen|at://did:plc:x/app.bsky.feed.generator/f', async (cursor) => {
      calls.push(cursor)
      return {feed: [{post: {uri: 'at://a/app.bsky.feed.post/1'}}] as never, cursor: 'next'}
    })
    const page = await read('c1')
    expect(calls).toEqual(['c1'])
    expect(page.cursor).toBe('next')
    expect(page.feed).toHaveLength(1)
  })

  it('reads nothing for the Kryphocron tab', async () => {
    let called = false
    const read = wrappedFeed(bridgeWithoutSource(), profileTabDesc('did:plc:x', 'kryphocron'), async () => {
      called = true
      return {feed: [{post: {uri: 'at://a/app.bsky.feed.post/1'}}] as never}
    })
    const page = await read()
    expect(called).toBe(false)
    expect(page.feed).toEqual([])
  })

  it('names profile tabs the way the shared code does', () => {
    expect(profileTabDesc('did:plc:x', 'posts')).toBe('author|did:plc:x|posts_and_author_threads')
    expect(profileTabDesc('did:plc:x', 'replies')).toBe('author|did:plc:x|posts_with_replies')
    expect(profileTabDesc('did:plc:x', 'likes')).toBe('likes|did:plc:x')
    expect(profileTabDesc('did:plc:x', 'kryphocron')).toBe('author|did:plc:x|horizon_private')
  })
})
