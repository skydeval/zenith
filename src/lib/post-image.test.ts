import {describe, expect, it, vi} from 'vitest'

vi.mock('#/state/queries/pds-detection', () => ({resolvePdsForIdentifier: async () => null}))

import {blobRefOf, wrapLines} from './post-image'

/* Every character one unit wide. */
const measure = (s: string) => [...s].length

describe('wrapLines', () => {
  it('fills lines word by word', () => {
    expect(wrapLines(measure, 'one two three four', 9)).toEqual(['one two', 'three', 'four'])
  })
  it('keeps the text’s own line breaks, blank lines included', () => {
    expect(wrapLines(measure, 'a\n\nb', 10)).toEqual(['a', '', 'b'])
  })
  it('breaks a word too long for a line', () => {
    expect(wrapLines(measure, 'abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij'])
  })
  it('never splits an emoji with a modifier', () => {
    const lines = wrapLines(measure, '👍🏽👍🏽👍🏽', 4)
    expect(lines.join('')).toBe('👍🏽👍🏽👍🏽')
    expect(lines.every((l) => !/^\p{Emoji_Modifier}/u.test(l))).toBe(true)
  })
})

describe('blobRefOf', () => {
  it('reads the account and picture from an image-server address', () => {
    expect(blobRefOf('https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:example/bafkreiexampleexampleexampleexampleexampleexampleexampl@jpeg')).toEqual({
      did: 'did:plc:example',
      cid: 'bafkreiexampleexampleexampleexampleexampleexampleexampl',
    })
    expect(blobRefOf('https://cdn.bsky.app/img/avatar/plain/did:web:example.com/bafkreiexampleexampleexampleexampleexampleexampleexampl')?.did).toBe('did:web:example.com')
  })
  it('gives nothing for other addresses', () => {
    expect(blobRefOf('https://example.com/a.png')).toBeUndefined()
    expect(blobRefOf(undefined)).toBeUndefined()
  })
})
