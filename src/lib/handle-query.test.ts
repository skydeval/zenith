import {describe, expect, it} from 'vitest'

import {exactActor, withExactFirst} from './handle-query'

describe('exact accounts in search', () => {
  it('knows a handle or a DID when it sees one', () => {
    expect(exactActor('@Sam.example.com ')).toBe('sam.example.com')
    expect(exactActor('alice.example.com')).toBe('alice.example.com')
    expect(exactActor('did:plc:abc123')).toBe('did:plc:abc123')
    expect(exactActor('sam')).toBeUndefined()
    expect(exactActor('two words.com')).toBeUndefined()
    expect(exactActor('trailing.')).toBeUndefined()
    expect(exactActor('a.b1')).toBeUndefined()
  })

  it('puts the exact account first, once', () => {
    const a = {did: 'a'}
    const b = {did: 'b'}
    expect(withExactFirst(b, [a, {did: 'b'}])).toEqual([b, a])
    expect(withExactFirst(undefined, [a])).toEqual([a])
  })
})
