import {describe, expect, it} from 'vitest'

import {songsFromAnswer} from './shared-songs'

describe('songsFromAnswer', () => {
  it('keeps songs the player knows, in order, as theirs', () => {
    const songs = songsFromAnswer('did:plc:them', {
      actor: 'did:plc:them',
      autoplay: false,
      songs: [
        {list: 'a', id: '1', url: 'https://youtu.be/x', kind: 'youtube', ref: 'x', title: 'One'},
        {list: 'a', id: '2', url: 'https://example.com/y', kind: 'spotify', ref: 'y'},
        {list: 'b', id: '3', url: 'javascript:alert(1)', kind: 'audio', ref: 'z'},
        {list: 'b', id: '4', url: 'https://soundcloud.com/a/b', kind: 'soundcloud', ref: 'https://soundcloud.com/a/b'},
      ],
    })
    expect(songs.map((s) => s.id)).toEqual(['did:plc:them|a|1', 'did:plc:them|b|4'])
    expect(songs[0]).toMatchObject({title: 'One', shared: false})
  })
  it('answers nothing for a missing list', () => {
    expect(songsFromAnswer('did:plc:them', undefined)).toEqual([])
  })
})
