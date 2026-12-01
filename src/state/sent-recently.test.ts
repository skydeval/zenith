import {describe, expect, it} from 'vitest'

import {authorAndKey, noteSent, sentRecently} from './reply'

describe('posts just sent from this device', () => {
  it('reads author and key from an Umbrae address and an at:// one', () => {
    expect(authorAndKey('at:space/did:plc:owner/tools.umbrae.space/g1/did:plc:writer/tools.umbrae.post/3abc')).toEqual({author: 'did:plc:writer', rkey: '3abc'})
    expect(authorAndKey('at://did:plc:writer/app.bsky.feed.post/3abc')).toEqual({author: 'did:plc:writer', rkey: '3abc'})
  })

  it('knows a post sent from any account here, by its author and key', () => {
    noteSent('at:space/did:plc:owner/tools.umbrae.space/g1/did:plc:system-member/tools.umbrae.post/3xyz')
    expect(sentRecently('did:plc:system-member', '3xyz')).toBe(true)
    expect(sentRecently('did:plc:someone-else', '3xyz')).toBe(false)
  })
})
