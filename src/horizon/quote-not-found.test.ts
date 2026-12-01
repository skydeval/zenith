import {describe, expect, it} from 'vitest'

import {passReasonOf} from '#/horizon/thread-lens/public-views'

const post = (embed: unknown) => ({
  uri: 'at://did:plc:aaaa/app.bsky.feed.post/1',
  cid: 'c',
  indexedAt: '2026-12-01T00:00:00Z',
  record: {text: 'hi'},
  author: {did: 'did:plc:aaaa', handle: 'a.test'},
  likeCount: 0,
  repostCount: 0,
  replyCount: 0,
  viewer: {replyDisabled: false},
  embed,
})
const found = {$type: 'app.bsky.embed.record#viewRecord', uri: 'at://did:plc:bbbb/app.bsky.feed.post/2'}
const notFound = {$type: 'app.bsky.embed.record#viewNotFound', uri: 'at://did:plc:bbbb/app.bsky.feed.post/2', notFound: true}

describe('a quote marked whole', () => {
  it('stands when the quoted post came back', () => {
    expect(passReasonOf({post: post({$type: 'app.bsky.embed.record#view', record: found}), embedWhole: true})).toBeUndefined()
  })

  it('is filled in from the AppView when the quoted post came back not found', () => {
    expect(passReasonOf({post: post({$type: 'app.bsky.embed.record#view', record: notFound}), embedWhole: true})).toBe('record embed')
    expect(
      passReasonOf({
        post: post({$type: 'app.bsky.embed.recordWithMedia#view', record: {record: notFound}, media: {$type: 'app.bsky.embed.external#view'}}),
        embedWhole: true,
      }),
    ).toBe('record embed')
  })
})
