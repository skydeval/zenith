import {describe, expect, it} from 'vitest'

import {gifFileUrl, mediaFileName} from './file-name'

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

describe('gifFileUrl', () => {
  it('finds the .gif behind each GIF host', () => {
    expect(gifFileUrl('https://media.tenor.com/abcAAAAC/cat.gif?hh=200&ww=300')).toBe('https://t.gifs.bsky.app/abcAAAAC/cat.gif')
    expect(gifFileUrl('https://static.klipy.com/ii/aa/80/03/x.gif?hh=1&ww=1&mp4=y')).toBe('https://k.gifs.bsky.app/ii/aa/80/03/x.gif')
    expect(gifFileUrl('https://giphy.com/gifs/funny-cat-l0MYt5jPR6QX5pnqM')).toBe('https://i.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif')
    expect(gifFileUrl('https://media2.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif')).toBe('https://i.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif')
    expect(gifFileUrl('https://i.giphy.com/l0MYt5jPR6QX5pnqM.webp')).toBe('https://i.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif')
    expect(gifFileUrl('https://example.com/a/b.gif')).toBe('https://example.com/a/b.gif')
  })
  it('has nothing for a link with no GIF file', () => {
    expect(gifFileUrl('https://example.com/video.mp4')).toBeUndefined()
    expect(gifFileUrl('http://example.com/a.gif')).toBeUndefined()
    expect(gifFileUrl('not a url')).toBeUndefined()
  })
})
