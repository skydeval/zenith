import {describe, expect, it} from 'vitest'

import {uploadedVideoRef} from './video-ref'

describe('uploadedVideoRef', () => {
  it('reads the owner and file from a Bluesky video address', () => {
    expect(uploadedVideoRef('https://video.bsky.app/watch/did%3Aplc%3Az72i7hdynmk6r22z27h6tvur/bafkreiapzmyzxc72yow7zhko4fgykat7ppbcvnz4wv7okwcwnesbasy5um/playlist.m3u8')).toEqual({
      did: 'did:plc:z72i7hdynmk6r22z27h6tvur',
      cid: 'bafkreiapzmyzxc72yow7zhko4fgykat7ppbcvnz4wv7okwcwnesbasy5um',
    })
  })
  it('ignores anything else', () => {
    expect(uploadedVideoRef('https://example.com/video.mp4')).toBeUndefined()
    expect(uploadedVideoRef('https://video.bsky.app/watch/not-a-did/x/playlist.m3u8')).toBeUndefined()
  })
})
