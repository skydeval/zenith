import {describe, expect, it} from 'vitest'

import {isQuoted, markQuoted} from './quoted'

describe('quoted posts', () => {
  it('remembers quotes per account, on this device', () => {
    const uri = 'at://did:plc:a/app.bsky.feed.post/1'
    expect(isQuoted('did:plc:me', uri)).toBe(false)
    markQuoted('did:plc:me', uri)
    expect(isQuoted('did:plc:me', uri)).toBe(true)
    expect(isQuoted('did:plc:other', uri)).toBe(false)
    expect(isQuoted('did:plc:me', uri)).toBe(true)
    expect(JSON.parse(localStorage.getItem('horizon-solid:quoted:did:plc:me')!)).toEqual([uri])
  })

  it('needs an account', () => {
    markQuoted('', 'at://x')
    expect(isQuoted('', 'at://x')).toBe(false)
  })
})
