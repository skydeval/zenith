import {describe, expect, it} from 'vitest'

import type {FeedItem} from '../types'
import {tuneFollowing} from './feed-tuning'

const ME = 'did:me'
const person = (did: string, following = false) => ({did, handle: `${did}.test`, viewer: following ? {following: 'at://f'} : {}})

function post(uri: string, author: ReturnType<typeof person>, extra: Record<string, unknown> = {}): FeedItem['post'] {
  return {uri, cid: 'c', author, record: {text: 'hi', createdAt: ''}, indexedAt: '', ...extra} as never
}

function reply(uri: string, author: ReturnType<typeof person>, parent: ReturnType<typeof person>, root = parent): FeedItem {
  const ref = {uri: 'x', cid: 'c'}
  return {
    post: post(uri, author, {record: {text: 'r', createdAt: '', reply: {root: ref, parent: ref}}}),
    reply: {
      parent: {...post(`${uri}-parent`, parent), $type: 'app.bsky.feed.defs#postView'} as never,
      root: {...post(`${uri}-root`, root), $type: 'app.bsky.feed.defs#postView'} as never,
    },
  }
}

const friend = person('did:friend', true)
const other = person('did:other', true)
const stranger = person('did:stranger')

describe('Following feed tuning', () => {
  it('shows replies only in conversations with people you follow', () => {
    const items = [reply('a', friend, other), reply('b', friend, stranger), reply('c', stranger, friend)]
    const kept = tuneFollowing(items, {}, ME, new Set()).map((i) => i.post.uri)
    expect(kept).toEqual(['a'])
  })

  it('hides replies to others when replies are off, but keeps self-threads', () => {
    const items = [reply('a', friend, other), reply('b', friend, friend)]
    const kept = tuneFollowing(items, {hideReplies: true}, ME, new Set()).map((i) => i.post.uri)
    expect(kept).toEqual(['b'])
  })

  it('drops reposts and quote posts when hidden', () => {
    const repost: FeedItem = {post: post('r', friend), reason: {$type: 'app.bsky.feed.defs#reasonRepost', by: other}}
    const quote: FeedItem = {post: post('q', friend, {embed: {$type: 'app.bsky.embed.record#view'}})}
    const plain: FeedItem = {post: post('p', friend)}
    expect(tuneFollowing([repost, quote, plain], {}, ME, new Set()).length).toBe(3)
    const kept = tuneFollowing([repost, quote, plain], {hideReposts: true, hideQuotePosts: true}, ME, new Set())
    expect(kept.map((i) => i.post.uri)).toEqual(['p'])
  })

  it('shows each thread once across pages, but keeps reposts', () => {
    const seen = new Set<string>()
    const first = reply('a', friend, other)
    const second = reply('b', other, friend)
    second.reply!.root = first.reply!.root
    expect(tuneFollowing([first], {}, ME, seen).length).toBe(1)
    expect(tuneFollowing([second], {}, ME, seen).length).toBe(0)
    const repost: FeedItem = {...first, reason: {$type: 'app.bsky.feed.defs#reasonRepost', by: other}}
    expect(tuneFollowing([repost], {}, ME, seen).length).toBe(1)
  })

  it('drops replies whose parent is missing', () => {
    const orphan = reply('o', friend, other)
    orphan.reply!.parent = {$type: 'app.bsky.feed.defs#notFoundPost'}
    expect(tuneFollowing([orphan], {}, ME, new Set()).length).toBe(0)
  })
})
