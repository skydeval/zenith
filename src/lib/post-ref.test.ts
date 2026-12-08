import {describe, expect, it} from 'vitest'

import {parsePostRef} from './post-ref'

describe('parsePostRef', () => {
  const want = {actor: 'alice.test', rkey: '3n3pnxy6p2s25'}
  it('reads handle/rkey, with or without @, and with a space', () => {
    expect(parsePostRef('alice.test/3n3pnxy6p2s25')).toEqual(want)
    expect(parsePostRef('@alice.test/3n3pnxy6p2s25')).toEqual(want)
    expect(parsePostRef('@Alice.Test 3n3pnxy6p2s25')).toEqual(want)
  })
  it('reads a DID in place of the handle', () => {
    expect(parsePostRef('did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/3n3pnxy6p2s25')).toEqual({actor: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', rkey: '3n3pnxy6p2s25'})
  })
  it('reads at:// addresses and post links', () => {
    expect(parsePostRef('at://alice.test/app.bsky.feed.post/3n3pnxy6p2s25')).toEqual(want)
    expect(parsePostRef('https://bsky.app/profile/alice.test/post/3n3pnxy6p2s25')).toEqual(want)
    expect(parsePostRef('example.com/profile/alice.test/post/3n3pnxy6p2s25?ref=x')).toEqual(want)
  })
  it('leaves ordinary searches alone', () => {
    expect(parsePostRef('cats and dogs')).toBeUndefined()
    expect(parsePostRef('and/or')).toBeUndefined()
    expect(parsePostRef('alice.test')).toBeUndefined()
    expect(parsePostRef('alice.test/profile.json')).toBeUndefined()
    expect(parsePostRef('at://alice.test/app.bsky.feed.like/3n3pnxy6p2s25')).toBeUndefined()
  })
})
