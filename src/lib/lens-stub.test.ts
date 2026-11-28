import {describe, expect, it} from 'vitest'

import type {PostView} from '../types'
import {isLensStub} from './lens-stub'

const post = (cid: string, handle: string) => ({uri: 'at://did:plc:a/app.bsky.feed.post/1', cid, author: {did: 'did:plc:a', handle}, record: {text: ''}, indexedAt: ''}) as unknown as PostView

describe('Thread Lens stand-ins', () => {
  it('tells one by its shape', () => {
    expect(isLensStub(post('', 'handle.invalid'))).toBe(true)
    expect(isLensStub(post('bafy', 'sam.test'))).toBe(false)
    expect(isLensStub(post('', 'sam.test'))).toBe(false)
    expect(isLensStub(undefined)).toBe(false)
  })
})
