import {describe, expect, it} from 'vitest'

import {mediaFileName} from './file-name'

describe('mediaFileName', () => {
  it('names a file for who posted it and what they wrote', () => {
    expect(mediaFileName({handle: 'alice.bsky.social', text: 'Sunset over the bay\nso pretty'})).toBe('alice.bsky.social - Sunset over the bay')
  })
  it('uses the alt text when the post has no text', () => {
    expect(mediaFileName({handle: 'a.test', text: '', alt: 'A cat'})).toBe('a.test - A cat')
  })
  it('drops characters files can’t have and cuts long text at a word', () => {
    expect(mediaFileName({handle: 'a.test', text: 'what? a/b: "c" <d>'})).toBe('a.test - what a b c d')
    const long = mediaFileName({text: 'one two three four five six seven eight nine ten eleven twelve thirteen'})
    expect(long.length).toBeLessThanOrEqual(60)
    expect(long.endsWith('twelve') || long.endsWith('eleven')).toBe(true)
  })
  it('falls back when there is nothing to go on', () => {
    expect(mediaFileName({})).toBe('video')
    expect(mediaFileName({text: '...'})).toBe('video')
  })
})
