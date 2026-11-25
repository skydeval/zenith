import {describe, expect, it} from 'vitest'

import {youTubePlaylistId} from './music-playlists'

describe('youTubePlaylistId', () => {
  it('reads a playlist link', () => {
    expect(youTubePlaylistId('https://www.youtube.com/playlist?list=PLabc_123')).toBe('PLabc_123')
  })
  it('reads the playlist from a video in it (Share from a playlist)', () => {
    expect(youTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc_123&index=3')).toBe('PLabc_123')
    expect(youTubePlaylistId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_abc')).toBe('OLAK5uy_abc')
  })
  it('leaves a video in a mix, Liked videos or Watch later as the one video', () => {
    expect(youTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')).toBeUndefined()
    expect(youTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=LL')).toBeUndefined()
    expect(youTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=WL')).toBeUndefined()
  })
  it('is nothing for a plain video', () => {
    expect(youTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeUndefined()
  })
})
