import {describe, expect, it} from 'vitest'

import {starterPackOf} from './link-aliases'

describe('starter pack links', () => {
  it('reads web links and at:// addresses', () => {
    expect(starterPackOf('https://bsky.app/starter-pack/alice.test/3abc')).toEqual({name: 'alice.test', rkey: '3abc'})
    expect(starterPackOf('https://bsky.app/start/did:plc:x/3abc')).toEqual({name: 'did:plc:x', rkey: '3abc'})
    expect(starterPackOf('at://did:plc:x/app.bsky.graph.starterpack/3abc')).toEqual({name: 'did:plc:x', rkey: '3abc'})
  })
  it('refuses anything else', () => {
    expect(starterPackOf('https://bsky.app/profile/alice.test')).toBeUndefined()
    expect(starterPackOf('at://did:plc:x/app.bsky.feed.post/3abc')).toBeUndefined()
    expect(starterPackOf(undefined)).toBeUndefined()
  })
})
