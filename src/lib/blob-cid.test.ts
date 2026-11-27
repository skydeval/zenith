import {describe, expect, it} from 'vitest'

import {blobCidOf} from './blob-cid'

const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'

describe('blob CIDs', () => {
  it('reads plain JSON, parsed and old forms', () => {
    expect(blobCidOf({$type: 'blob', ref: {$link: CID}, mimeType: 'image/jpeg', size: 1})).toBe(CID)
    expect(blobCidOf({$type: 'blob', ref: {toString: () => CID}, mimeType: 'image/jpeg', size: 1})).toBe(CID)
    expect(blobCidOf({cid: CID, mimeType: 'image/jpeg'})).toBe(CID)
  })
  it('gives nothing for anything else', () => {
    expect(blobCidOf(undefined)).toBeUndefined()
    expect(blobCidOf({ref: {}})).toBeUndefined()
    expect(blobCidOf('x')).toBeUndefined()
  })
})
