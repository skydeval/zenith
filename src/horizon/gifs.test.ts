import {describe, expect, it} from 'vitest'

import {gifParams, gifPreviewUrl} from './gifs'

describe('GIFs', () => {
  it('asks: web key, 30, PG-13, region, then the query', () => {
    const p = new URLSearchParams(gifParams({q: 'cats', pos: undefined}, 'gb'))
    expect(p.get('client_key')).toBe('bluesky-web')
    expect(p.get('limit')).toBe('30')
    expect(p.get('contentfilter')).toBe('low')
    expect(p.get('locale')).toBe('gb')
    expect(p.get('q')).toBe('cats')
    expect(p.has('pos')).toBe(false)
  })

  it('loads previews through the proxy hostnames', () => {
    expect(gifPreviewUrl('https://static.klipy.com/a/b.gif')).toBe('https://k.gifs.bsky.app/a/b.gif')
    expect(gifPreviewUrl('https://media.tenor.com/x.gif')).toBe('https://t.gifs.bsky.app/x.gif')
    expect(gifPreviewUrl('https://example.com/x.gif')).toBe('https://example.com/x.gif')
    expect(gifPreviewUrl('not a url')).toBe('')
  })
})
