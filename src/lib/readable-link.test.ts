import {describe, expect, it} from 'vitest'

import {readableLink} from './paths'

describe('copied links', () => {
  it('keeps the colons in an account ID', () => {
    expect(readableLink('https://horizon.example/profile/did%3Aplc%3Aabc/post/3k')).toBe('https://horizon.example/profile/did:plc:abc/post/3k')
    expect(readableLink('https://horizon.example/profile/sam.test')).toBe('https://horizon.example/profile/sam.test')
  })
})
