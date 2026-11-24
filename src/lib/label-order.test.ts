import {describe, expect, it} from 'vitest'

import {orderBySource} from './moderation'

describe('orderBySource', () => {
  const pill = (name: string, src?: string) => ({name, src})

  it('puts labels in the order of the labeler list', () => {
    const labels = [pill('violet', 'did:v'), pill('red', 'did:r'), pill('green', 'did:g')]
    expect(orderBySource(labels, ['did:r', 'did:g', 'did:v']).map((l) => l.name)).toEqual(['red', 'green', 'violet'])
  })

  it('keeps labels from unlisted labelers after the listed ones, in their order', () => {
    const labels = [pill('bsky', 'did:bsky'), pill('self'), pill('red', 'did:r'), pill('other', 'did:x')]
    expect(orderBySource(labels, ['did:r']).map((l) => l.name)).toEqual(['red', 'bsky', 'self', 'other'])
  })

  it('keeps one labeler’s labels in their own order', () => {
    const labels = [pill('b2', 'did:b'), pill('a1', 'did:a'), pill('b1', 'did:b'), pill('a2', 'did:a')]
    expect(orderBySource(labels, ['did:a', 'did:b']).map((l) => l.name)).toEqual(['a1', 'a2', 'b2', 'b1'])
  })

  it('leaves labels alone without a list', () => {
    const labels = [pill('x', 'did:x'), pill('y', 'did:y')]
    expect(orderBySource(labels, undefined)).toBe(labels)
  })
})
