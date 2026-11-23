import {describe, expect, it} from 'vitest'

import {archiveItemId, songFromUrl} from './music'

const kindOf = (u: string) => {
  const s = songFromUrl(u)
  return 'error' in s ? 'error' : `${s.kind} ${s.ref}`
}

describe('songFromUrl', () => {
  it('reads each player’s links', () => {
    expect(kindOf('https://www.youtube.com/watch?v=jNQXAC9IVRw')).toBe('youtube jNQXAC9IVRw')
    expect(kindOf('https://vimeo.com/76979871')).toBe('vimeo 76979871')
    expect(kindOf('https://vimeo.com/76979871/abc123')).toBe('vimeo 76979871?h=abc123')
    expect(kindOf('https://player.vimeo.com/video/76979871?h=ff00')).toBe('vimeo 76979871?h=ff00')
    expect(kindOf('https://www.mixcloud.com/spartacus/party-time/')).toBe('mixcloud /spartacus/party-time/')
    expect(kindOf('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x')).toBe('spotify spotify:track:4cOdK2wGLETKBW3PvgPWqT')
    expect(kindOf('https://open.spotify.com/intl-de/episode/4cOdK2wGLETKBW3PvgPWqT')).toBe('spotify spotify:episode:4cOdK2wGLETKBW3PvgPWqT')
    expect(kindOf('https://example.org/music/song%20one.mp3')).toBe('audio https://example.org/music/song%20one.mp3')
  })

  it('takes Bandcamp’s embed code, and explains when given a plain link', () => {
    const code =
      '<iframe style="border: 0; width: 350px; height: 470px;" src="https://bandcamp.com/EmbeddedPlayer/album=123/size=large/bgcol=ffffff/linkcol=0687f5/tracklist=false/track=456/transparent=true/" seamless><a href="https://x.bandcamp.com/album/y">Y by X</a></iframe>'
    const s = songFromUrl(code)
    expect('error' in s ? s.error : [s.kind, s.ref, s.url, s.title]).toEqual(['bandcamp', 'album=123', 'https://x.bandcamp.com/album/y', 'Y by X'])
    expect(kindOf('https://x.bandcamp.com/track/z')).toBe('error')
  })

  it('says why a Spotify list can’t be added', () => {
    const s = songFromUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')
    expect('error' in s && s.error).toMatch(/one at a time/)
  })

  it('finds Internet Archive items', () => {
    expect(archiveItemId('https://archive.org/details/gd1977-05-08.shure57.stevenson.29303.flac16')).toBe('gd1977-05-08.shure57.stevenson.29303.flac16')
    expect(archiveItemId('https://archive.org/download/x/y.mp3')).toBeUndefined()
  })
})
