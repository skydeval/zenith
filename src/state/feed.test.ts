import {describe, expect, it} from 'vitest'

import type {FeedItem} from '../types'
import {createFeed, type FeedPage} from './feed'

const item = (n: number) => ({post: {uri: `at://p/${n}`}}) as unknown as FeedItem
const page = (ns: number[], cursor = 'c'): FeedPage => ({feed: ns.map(item), cursor})

describe('createFeed putOnTop', () => {
  it('puts only the new posts above, keeping the shown ones as they are', async () => {
    const feed = createFeed(async () => page([3, 2, 1]))
    await feed.more()
    const shown = feed.items()
    const fresh = page([5, 4, 3, 2])
    expect(feed.countNew(fresh)).toBe(2)
    feed.putOnTop(fresh)
    expect(feed.items().map((i) => i.post.uri)).toEqual(['at://p/5', 'at://p/4', 'at://p/3', 'at://p/2', 'at://p/1'])
    expect(feed.items()[2]).toBe(shown[0])
    expect(feed.takeArrived(feed.items()[0]!)).toBe(true)
    expect(feed.takeArrived(feed.items()[2]!)).toBe(false)
    expect(feed.countNew(fresh)).toBe(0)
  })
  it('replaces the list when the new page never meets it', async () => {
    const feed = createFeed(async () => page([3, 2, 1]))
    await feed.more()
    feed.putOnTop(page([9, 8], 'next'))
    expect(feed.items().map((i) => i.post.uri)).toEqual(['at://p/9', 'at://p/8'])
  })
})
