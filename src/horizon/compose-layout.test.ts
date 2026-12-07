import {describe, expect, it} from 'vitest'

import {buildThread, type ComposeImage} from './compose'

const pics = (n: number): ComposeImage[] =>
  Array.from({length: n}, (_, i) => ({alt: '', source: {id: `p${i}`, path: `blob:${i}`, width: 10, height: 10, mime: 'image/png'}}))
const media = (n: number, carousel?: boolean) => (buildThread('hi', undefined, pics(n), {firstCarousel: carousel}).posts[0]!.embed.media as {type: string})?.type

describe('picture layout', () => {
  it('sends a grid up to 4 pictures unless a carousel is chosen', () => {
    expect(media(1)).toBe('images')
    expect(media(4)).toBe('images')
    expect(media(3, true)).toBe('gallery')
  })
  it('sends 5 to 10 pictures as a carousel', () => {
    expect(media(5)).toBe('gallery')
    expect(media(10, false)).toBe('gallery')
  })
})

describe('link cards in a thread', () => {
  it('sends each post its own link card', () => {
    const t = buildThread('first', undefined, [], {
      firstLink: 'https://example.com/a',
      more: [
        {id: 'b', text: 'second https://example.com/b', images: [], link: 'https://example.com/b'},
        {id: 'c', text: 'third', images: []},
      ],
    })
    expect(t.posts.map((p) => (p.embed.link as {uri?: string} | undefined)?.uri)).toEqual(['https://example.com/a', 'https://example.com/b', undefined])
  })
})
