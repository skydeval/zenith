import {describe, expect, it} from 'vitest'

import {yourRepliesFirst} from './your-replies-first'

const item = (name: string, depth: number, did: string) => ({name, depth, value: {post: {author: {did}}}})
const names = (list: {name: string}[]) => list.map((i) => i.name)

describe('yourRepliesFirst', () => {
  const thread = [
    item('a', 1, 'did:other1'),
    item('a1', 2, 'did:other2'),
    item('b', 1, 'did:other2'),
    item('c', 1, 'did:me'),
    item('c1', 2, 'did:other1'),
    item('d', 1, 'did:other3'),
    item('d1', 2, 'did:me'),
    item('e', 1, 'did:other1'),
  ]

  it('puts the branches with your replies first, each with its own replies', () => {
    expect(names(yourRepliesFirst(thread, 'did:me'))).toEqual(['c', 'c1', 'd', 'd1', 'a', 'a1', 'b', 'e'])
  })

  it('leaves a thread without your replies as it was', () => {
    expect(names(yourRepliesFirst(thread, 'did:nobody'))).toEqual(names(thread))
  })

  it('leaves it as it was when signed out', () => {
    expect(names(yourRepliesFirst(thread, undefined))).toEqual(names(thread))
  })
})
