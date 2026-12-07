import {describe, expect, it} from 'vitest'

import {firstLink} from './first-link'

describe('firstLink', () => {
  it('finds links with or without https://, once finished', () => {
    expect(firstLink('www.imdb.com/title/tt0093779', true)).toBe('https://www.imdb.com/title/tt0093779')
    expect(firstLink('see imdb.com/title/tt0093779 ok')).toBe('https://imdb.com/title/tt0093779')
    expect(firstLink('https://example.com/a.')).toBe('https://example.com/a')
    expect(firstLink('https://example.com/a. more')).toBe('https://example.com/a')
    expect(firstLink('still typing https://exam')).toBeUndefined()
    expect(firstLink('e.g. this is fine')).toBeUndefined()
  })
})
