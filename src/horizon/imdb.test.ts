import {describe, expect, it} from 'vitest'

import {imdbCardOf, imdbIdOf} from '#/horizon/link-cards/imdb'

describe('IMDb link cards', () => {
  it('finds a title or a person in an IMDb address', () => {
    expect(imdbIdOf('https://www.imdb.com/title/tt0093779/')).toBe('tt0093779')
    expect(imdbIdOf('https://m.imdb.com/name/nm0000123/?ref_=x')).toBe('nm0000123')
    expect(imdbIdOf('https://www.imdb.com/de/title/tt0093779')).toBe('tt0093779')
    expect(imdbIdOf('https://example.com/title/tt0093779')).toBeUndefined()
  })
  it('makes a card from the lookup answer', () => {
    const card = imdbCardOf('tt0093779', {
      d: [{id: 'tt0093779', l: 'The Princess Bride', q: 'feature', s: 'Cary Elwes, Mandy Patinkin', y: 1987, i: {imageUrl: 'https://m.media-amazon.com/images/M/abc._V1_.jpg'}}],
    })
    expect(card).toEqual({
      title: 'The Princess Bride (1987)',
      description: 'Movie · Cary Elwes, Mandy Patinkin',
      image: 'https://m.media-amazon.com/images/M/abc._V1_SX600.jpg',
    })
    expect(imdbCardOf('tt1', {d: []})).toBeUndefined()
  })
})
