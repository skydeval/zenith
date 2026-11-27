import {describe, expect, it} from 'vitest'

import type {FeedItem, PostView} from '../types'
import {sliceOf, trimSlices} from './feed-slice'

const author = {did: 'did:plc:a', handle: 'a.test'}
const post = (uri: string, parent?: string): PostView =>
  ({uri, cid: 'c', author, indexedAt: '', record: {text: '', createdAt: '', ...(parent ? {reply: {parent: {uri: parent}, root: {uri: 'r'}}} : {})}}) as unknown as PostView

describe('feed slices', () => {
  it('shows a post alone when it isn’t a reply, or is a repost', () => {
    expect(sliceOf({post: post('p')})).toEqual({gap: false, numbers: {post: undefined}})
    const repost = {post: post('p', 'x'), reply: {parent: post('x', 'r'), root: post('r')}, reason: {$type: 'app.bsky.feed.defs#reasonRepost'}} as FeedItem
    expect(sliceOf(repost).parent).toBeUndefined()
  })

  it('shows the parent when it is the first post', () => {
    const s = sliceOf({post: post('p', 'r'), reply: {parent: post('r'), root: post('r')}})
    expect(s.root).toBeUndefined()
    expect(s.parent?.uri).toBe('r')
    expect(s.gap).toBe(false)
  })

  it('shows the first post, a gap, then the parent', () => {
    const s = sliceOf({post: post('p', 'x'), reply: {parent: post('x', 'y'), root: post('r')}})
    expect([s.root?.uri, s.gap, s.parent?.uri]).toEqual(['r', true, 'x'])
    const close = sliceOf({post: post('p', 'x'), reply: {parent: post('x', 'r'), root: post('r')}})
    expect(close.gap).toBe(false)
  })

  it('numbers the parent and first post from the reply’s number', () => {
    const item = {post: post('p', 'x'), reply: {parent: post('x', 'y'), root: post('r')}, opThreadPostIndex: 4, opThreadPostCount: 4} as FeedItem
    expect(sliceOf(item).numbers).toEqual({post: {index: 4, count: 4}, parent: {index: 3, count: 4}, root: {index: 1, count: 4}})
  })

  it('leaves out a parent that isn’t there to show', () => {
    const s = sliceOf({post: post('p', 'x'), reply: {parent: {$type: 'app.bsky.feed.defs#notFoundPost'}, root: post('r')}})
    expect(s.parent).toBeUndefined()
  })
})

describe('feed slice trimming', () => {
  it('drops context shown higher up, and replies already shown', () => {
    const a = {post: post('c', 'b'), reply: {parent: post('b', 'r'), root: post('r')}}
    const b = {post: post('e', 'd'), reply: {parent: post('d', 'r'), root: post('r')}}
    const again = {post: post('c', 'b'), reply: {parent: post('b', 'r'), root: post('r')}}
    const t = trimSlices([a, b, again], sliceOf)
    expect(t.get(a)).toEqual({root: true, gap: false, parent: true, hidden: false})
    expect(t.get(b)).toEqual({root: false, gap: false, parent: true, hidden: false})
    expect(t.get(again)?.hidden).toBe(true)
  })
})
