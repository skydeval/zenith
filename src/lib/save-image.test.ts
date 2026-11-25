import {describe, expect, it} from 'vitest'

import {cdnDownloadUrl, savedName} from './save-image'

describe('cdnDownloadUrl', () => {
  it("uses the image server's download preset", () => {
    expect(cdnDownloadUrl('https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:x/bafkabc@jpeg')).toBe('https://cdn.bsky.app/img/download/plain/did:plc:x/bafkabc@jpeg')
  })
  it('leaves other pictures alone', () => {
    expect(cdnDownloadUrl('https://pds.example/xrpc/com.atproto.sync.getBlob?did=x&cid=y')).toBeUndefined()
  })
})

describe('savedName', () => {
  it('is the picture id, as a jpg', () => {
    expect(savedName('https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:x/bafkabc@jpeg')).toBe('bafkabc.jpg')
  })
})
