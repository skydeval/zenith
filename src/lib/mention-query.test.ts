import {describe, expect, it} from 'vitest'

import {mentionAt} from './mention-query'

describe('mentionAt', () => {
  it('finds the handle being typed', () => {
    expect(mentionAt('hi @ali', 7)).toEqual({start: 3, term: 'ali'})
    expect(mentionAt('@bob.bsky.so', 12)).toEqual({start: 0, term: 'bob.bsky.so'})
    expect(mentionAt('(@ca', 4)).toEqual({start: 1, term: 'ca'})
  })
  it('needs a character after the @', () => {
    expect(mentionAt('hi @', 4)).toBeUndefined()
  })
  it('ignores emails and finished words', () => {
    expect(mentionAt('me@site.com', 11)).toBeUndefined()
    expect(mentionAt('hi @ali there', 13)).toBeUndefined()
  })
  it('ignores a caret in the middle of a handle', () => {
    expect(mentionAt('hi @alice', 6)).toBeUndefined()
  })
})
